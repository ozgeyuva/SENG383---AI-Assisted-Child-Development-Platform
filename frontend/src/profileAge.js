export function profileAge(child) {
  if (child.age != null) return child.age
  if (!child.date_of_birth) return null
  const birth = new Date(child.date_of_birth)
  if (Number.isNaN(birth.getTime())) return null
  const today = new Date()
  const birthday = birth.getUTCMonth() * 100 + birth.getUTCDate()
  const current = today.getMonth() * 100 + today.getDate()
  return today.getFullYear() - birth.getUTCFullYear() - Number(current < birthday)
}
