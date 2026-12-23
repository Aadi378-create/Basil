// Restaurant order geofence. The browser's position is not an identity or location attestation.
export const orderRadiusMeters = 200
const maxAccuracyMeters = 50
const maxAgeMs = 60000
const numericalToleranceMeters = 1e-6

const validPoint = (lat, lon) =>
  Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180

const decimal = (value) =>
  typeof value === 'string' && /^[-+]?\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : NaN

export function basilOrderCenter(env) {
  const { BASIL_ORDER_LATITUDE, BASIL_ORDER_LONGITUDE } = env
  if (BASIL_ORDER_LATITUDE === undefined && BASIL_ORDER_LONGITUDE === undefined) return null
  const latitude = decimal(BASIL_ORDER_LATITUDE),
    longitude = decimal(BASIL_ORDER_LONGITUDE)
  return validPoint(latitude, longitude) ? { latitude, longitude } : { invalid: true }
}

function distanceMeters(a, b) {
  const rad = Math.PI / 180
  const dLat = (b.latitude - a.latitude) * rad,
    dLon = (b.longitude - a.longitude) * rad
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371008.8 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))))
}

export function checkOrderPosition(center, position, now = Date.now()) {
  if (!center) return
  if (center.invalid) throw Error('Ordering paused while the restaurant location is being configured. Ask staff for help.')
  if (!position || !validPoint(position.latitude, position.longitude) ||
    !Number.isFinite(position.capturedAt) || position.capturedAt < now - maxAgeMs ||
    position.capturedAt > now + 10000) {
    throw Error('Please allow location access and try placing the order again.')
  }
  if (!Number.isFinite(position.accuracy) || position.accuracy <= 0 || position.accuracy > maxAccuracyMeters) {
    throw Error('Please turn on precise location and try again closer to the restaurant.')
  }
  const distance = distanceMeters(center, position)
  if (distance - orderRadiusMeters > numericalToleranceMeters) throw Error('Please be within 200 metres of the restaurant to place an order.')
  if (distance + position.accuracy - orderRadiusMeters > numericalToleranceMeters) {
    throw Error('Please move closer to the restaurant so we can verify you are within 200 metres.')
  }
}
