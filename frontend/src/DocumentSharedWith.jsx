import lockIcon from './assets/document-lock.svg'

function toneFor(type = '') {
  const value = type.toLowerCase()
  if (value.includes('teacher')) return 'teacher'
  if (value.includes('psych')) return 'psychologist'
  if (value.includes('coach')) return 'coach'
  return 'default'
}

export default function DocumentSharedWith({ recipients, isPrivate }) {
  const valid = Array.isArray(recipients) && typeof isPrivate === 'boolean' &&
    recipients.every(person => (
      Number.isSafeInteger(person?.id) && person.id > 0 &&
      typeof person.first_name === 'string' &&
      typeof person.last_name === 'string' &&
      (person.specialist_type === undefined || typeof person.specialist_type === 'string')
    )) &&
    new Set(recipients.map(person => person.id)).size === recipients.length &&
    isPrivate === (recipients.length === 0)

  if (!valid) {
    return <span className="document-sharing-unavailable">Sharing unavailable</span>
  }

  if (isPrivate) {
    return (
      <span className="document-private">
        <img src={lockIcon} alt="" />
        <span>Private</span>
      </span>
    )
  }

  return (
    <ul className="document-shared-with" aria-label="Shared with specialists">
      {recipients.map(person => {
        const name = [person.first_name, person.last_name]
          .map(part => part.trim()).filter(Boolean).join(' ')
        const initials = [person.first_name, person.last_name]
          .map(part => Array.from(part.trim())[0] || '').join('').toUpperCase()
        const label = person.specialist_type
          ? `${name} · ${person.specialist_type}` : name

        return (
          <li key={person.id}>
            <span
              className={`document-recipient-avatar tone-${toneFor(person.specialist_type)}`}
              role="img"
              aria-label={label}
              title={label}
              tabIndex={0}
            >
              <span aria-hidden="true">{initials || '?'}</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}
