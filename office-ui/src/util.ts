export function sanitizeId(id: string) {
  let sanitized = id

  if (sanitized.length > 9 && sanitized.endsWith('-ss')) {
    sanitized = sanitized.substring(0, sanitized.length - 3)
  }

  return sanitized.replace(/[^0-9a-z]/gi, 'G')
}

const colorArr = [
  '#7bf1a8',
  '#ff7e50',
  '#9acd32',
  '#daa520',
  '#ff69b4',
  '#c085f6',
  '#1e90ff',
  '#5f9da0',
]

// determine name color by first character charCode
export function getColorByString(string: string) {
  return colorArr[Math.floor(string.charCodeAt(0) % colorArr.length)]
}

export function getAvatarString(name: string) {
  const part = name.split(' ')
  return part.length < 2 ? part[0][0] : part[0][0] + part[1][0]
}

/** Parse FastAPI error payloads (string `detail` or Pydantic 422 `detail` array) into readable text. */
export function extractApiError(data: any, fallback: string): string {
  if (!data) return fallback
  const detail = data.detail
  if (typeof detail === 'string' && detail.trim()) return detail.trim()
  if (Array.isArray(detail) && detail.length > 0) {
    const parts = detail
      .map((item: any) => {
        if (typeof item === 'string') return item
        if (item && typeof item === 'object') {
          const loc = Array.isArray(item.loc) ? item.loc.filter((x: any) => x !== 'body').join('.') : ''
          const msg = item.msg || JSON.stringify(item)
          return loc ? `${loc}: ${msg}` : String(msg)
        }
        return String(item)
      })
      .filter(Boolean)
    if (parts.length > 0) return parts.join('; ')
  }
  if (typeof data.message === 'string' && data.message.trim()) return data.message.trim()
  return fallback
}
