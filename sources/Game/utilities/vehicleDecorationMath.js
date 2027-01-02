// Vehicle decoration — pure math / data (no browser / Game dependency).
//
// Part table + accessory anchor derivation shared by Game/VehicleDecoration.js
// and tests/vehicle-decoration-math.test.mjs. Kept dependency-free on purpose so
// node can import it without pulling three/webgpu or the whole Game bundle.
//
// Chassis local space follows vehicleSpoilerMath.js: +X front, +Y up, Z width.
// The rear of the car is -X.

export const DECORATION_STORAGE_KEY = 'decoration:parts'
export const DECORATION_VERSION = 1

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const degToRad = (deg) => (deg * Math.PI) / 180

// ---------------------------------------------------------------------------
// Part definitions
//
// `keywords` / `patterns` decide which chassis descendant meshes belong to a
// part. Matching is case-insensitive; keywords are substrings, patterns are
// regular-expression sources (anchors allowed). The names below were checked
// against the shipped GLBs — see evidence/f3-decoration.md §2:
//   static/vehicle/default.glb      bodyPainted / common / wheelPainted / ...
//   static/vehicle/oldSchool.glb    bodyBlack / bodyPainted / wheel / ...
// Only the rims resolve on those models; hood/roof/trim panels are merged into
// a single `bodyPainted` shell, so VehicleDecoration falls back to a region
// overlay on that shell (`sourcePattern` + `computePartRegions`).
// ---------------------------------------------------------------------------
export const PART_DEFS = [
    {
        id: 'hood',
        name: '引擎盖',
        label: 'Hood',
        keywords: [ 'hood', 'bonnet', 'enginecover', 'engine cover' ],
        patterns: [],
        sourcePattern: '^bodypainted\\.?\\d*$',
    },
    {
        id: 'roof',
        name: '车顶',
        label: 'Roof',
        keywords: [ 'roof', 'toppanel', 'top panel' ],
        patterns: [],
        sourcePattern: '^bodypainted\\.?\\d*$',
    },
    {
        id: 'rims',
        name: '轮毂',
        label: 'Rims',
        keywords: [ 'rim', 'hubcap', 'wheelpainted' ],
        // `wheel` alone is the oldSchool rim mesh; guard/suspension/cylinder are
        // separate nodes and must not be caught by the bare keyword.
        patterns: [ '^wheel(\\.\\d+)?$' ],
        sourcePattern: null,
    },
    {
        id: 'trim',
        name: '饰条',
        label: 'Trim',
        keywords: [ 'trim', 'molding', 'moulding', 'apron' ],
        patterns: [],
        sourcePattern: '^bodypainted\\.?\\d*$',
    },
]

export const ACCESSORY_DEFS = [
    { id: 'frontLip', name: '前铲', label: 'Front lip', anchor: 'frontLower' },
    { id: 'roofBox', name: '顶箱', label: 'Roof box', anchor: 'roof' },
    { id: 'diffuser', name: '扩散器', label: 'Diffuser', anchor: 'rearLower' },
]

const PART_BY_ID = new Map(PART_DEFS.map((part) => [ part.id, part ]))
const ACCESSORY_BY_ID = new Map(ACCESSORY_DEFS.map((accessory) => [ accessory.id, accessory ]))

export function getPartDef(partId)
{
    return PART_BY_ID.get(partId) ?? null
}

export function getAccessoryDef(accessoryId)
{
    return ACCESSORY_BY_ID.get(accessoryId) ?? null
}

// True when a mesh/node name belongs to the given part. Exported for tests and
// for the manager's traversal filter.
export function matchesPartName(partDef, name)
{
    if(!partDef || typeof name !== 'string' || name.length === 0)
        return false

    const lower = name.toLowerCase()
    if(partDef.keywords?.some((keyword) => lower.includes(keyword.toLowerCase())))
        return true

    if(partDef.patterns?.some((source) => new RegExp(source, 'i').test(name)))
        return true

    return false
}

// ---------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------

// '#rgb' | '#rrggbb' -> lowercase '#rrggbb'. Anything else -> null.
export function normalizeHex(color)
{
    if(typeof color !== 'string')
        return null

    const value = color.trim().toLowerCase()
    if(!value.startsWith('#'))
        return null

    const hex = value.slice(1)
    if(/^[0-9a-f]{3}$/.test(hex))
        return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`

    if(/^[0-9a-f]{6}$/.test(hex))
        return `#${hex}`

    return null
}

// ---------------------------------------------------------------------------
// State (versioned, fault-tolerant)
// ---------------------------------------------------------------------------

export function emptyState()
{
    const accessories = {}
    for(const accessory of ACCESSORY_DEFS)
        accessories[accessory.id] = false

    return { parts: {}, accessories }
}

// Sanitize + stamp the envelope. Unknown ids and invalid colours are dropped so
// corrupt storage can never reach the render path.
export function serializeState(state)
{
    const clean = emptyState()
    const source = state && typeof state === 'object' ? state : {}

    if(source.parts && typeof source.parts === 'object')
    {
        for(const part of PART_DEFS)
        {
            const hex = normalizeHex(source.parts[part.id])
            if(hex)
                clean.parts[part.id] = hex
        }
    }

    if(source.accessories && typeof source.accessories === 'object')
    {
        for(const accessory of ACCESSORY_DEFS)
        {
            if(source.accessories[accessory.id] === true)
                clean.accessories[accessory.id] = true
        }
    }

    return { v: DECORATION_VERSION, ...clean }
}

// Accepts a JSON string or an already-parsed object. Never throws: bad input
// degrades to the empty state.
export function parseState(raw)
{
    let parsed = raw

    if(typeof raw === 'string')
    {
        try
        {
            parsed = JSON.parse(raw)
        }
        catch
        {
            return emptyState()
        }
    }

    if(!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        return emptyState()

    // Tolerate both the versioned envelope ({ v, parts, accessories }) and a
    // bare { parts, accessories } object.
    const body = parsed.parts || parsed.accessories ? parsed : (parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed)

    return serializeState(body)
}

// ---------------------------------------------------------------------------
// Accessory anchors (chassis local, derived from the painted body box)
// ---------------------------------------------------------------------------

function assertBodyBox(box)
{
    if(!box || !box.min || !box.max)
        throw new TypeError('computeAccessoryTransforms: bodyBox needs { min, max }')

    for(const axis of [ 'x', 'y', 'z' ])
    {
        if(typeof box.min[axis] !== 'number' || typeof box.max[axis] !== 'number')
            throw new TypeError(`computeAccessoryTransforms: bodyBox ${axis} bounds must be numbers`)
    }
}

// Three mounting frames in chassis-local space. Sizes scale with the body so
// the same formulas hold for default.glb and oldSchool.glb.
//   frontLip -> lower edge of the front bumper   (+X, low Y)
//   roofBox  -> roof panel                       (mid X, top Y)
//   diffuser -> lower edge of the rear bumper    (-X, low Y)
export function computeAccessoryTransforms(bodyBox)
{
    assertBodyBox(bodyBox)

    const length = bodyBox.max.x - bodyBox.min.x
    const height = bodyBox.max.y - bodyBox.min.y
    const width = bodyBox.max.z - bodyBox.min.z

    if(length <= 0 || height <= 0 || width <= 0)
        throw new TypeError('computeAccessoryTransforms: bodyBox must have positive extents')

    // Same span budget as the spoiler mount (vehicleSpoilerMath.computeMount).
    const halfSpan = clamp(0.42 * width, 0.55, 0.85)
    const midX = bodyBox.min.x + 0.5 * length

    const frontLipSize = { x: 0.16 * length, y: 0.07 * height, z: 2 * halfSpan * 0.94 }
    const roofBoxSize = { x: 0.26 * length, y: 0.16 * height, z: 2 * halfSpan * 0.72 }
    const diffuserSize = { x: 0.22 * length, y: 0.05 * height, z: 2 * halfSpan * 0.88 }

    return {
        frontLip: {
            position: {
                x: bodyBox.max.x - 0.45 * frontLipSize.x,
                y: bodyBox.min.y + 0.5 * frontLipSize.y,
                z: 0,
            },
            rotation: { x: 0, y: 0, z: degToRad(-6) },
            size: frontLipSize,
        },
        roofBox: {
            position: {
                x: midX - 0.03 * length,
                y: bodyBox.max.y + 0.5 * roofBoxSize.y,
                z: 0,
            },
            rotation: { x: 0, y: 0, z: 0 },
            size: roofBoxSize,
        },
        diffuser: {
            position: {
                x: bodyBox.min.x + 0.45 * diffuserSize.x,
                y: bodyBox.min.y + 0.5 * diffuserSize.y,
                z: 0,
            },
            rotation: { x: 0, y: 0, z: degToRad(-8) },
            size: diffuserSize,
        },
    }
}

// Region boxes (chassis local) used when a part has no dedicated mesh. Each
// entry is a half-open-ish AABB a triangle centroid must fall inside:
//   hood  -> front upper shell
//   roof  -> middle upper shell
//   trim  -> side bands along the full length
export function computePartRegions(bodyBox)
{
    assertBodyBox(bodyBox)

    const length = bodyBox.max.x - bodyBox.min.x
    const height = bodyBox.max.y - bodyBox.min.y
    const halfWidth = 0.5 * (bodyBox.max.z - bodyBox.min.z)
    const centerZ = bodyBox.min.z + halfWidth

    return {
        hood: {
            min: { x: bodyBox.max.x - 0.34 * length, y: bodyBox.max.y - 0.42 * height, z: bodyBox.min.z },
            max: { x: bodyBox.max.x, y: bodyBox.max.y, z: bodyBox.max.z },
        },
        roof: {
            min: { x: bodyBox.min.x + 0.18 * length, y: bodyBox.max.y - 0.20 * height, z: bodyBox.min.z },
            max: { x: bodyBox.max.x - 0.30 * length, y: bodyBox.max.y, z: bodyBox.max.z },
        },
        trim: {
            min: { x: bodyBox.min.x, y: bodyBox.min.y, z: centerZ + 0.78 * halfWidth },
            max: { x: bodyBox.max.x, y: bodyBox.max.y, z: bodyBox.max.z },
        },
        // Trim is a two-sided band; the mirrored box is the negative-Z half.
        trimMirror: {
            min: { x: bodyBox.min.x, y: bodyBox.min.y, z: bodyBox.min.z },
            max: { x: bodyBox.max.x, y: bodyBox.max.y, z: centerZ - 0.78 * halfWidth },
        },
    }
}

export function pointInRegion(point, region)
{
    if(!point || !region || !region.min || !region.max)
        return false

    return point.x >= region.min.x && point.x <= region.max.x
        && point.y >= region.min.y && point.y <= region.max.y
        && point.z >= region.min.z && point.z <= region.max.z
}
