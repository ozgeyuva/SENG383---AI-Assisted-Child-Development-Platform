import { useState } from 'react'
import EventForm from './EventForm'
import UpcomingEvents from './UpcomingEvents'
import WeeklyCalendar from './WeeklyCalendar'

export default function ChildSchedule({ childId, token, readOnly = false }) {
  const [refresh, setRefresh] = useState(0)

  return (
    <div className="program-layout">
      <div className="program-primary">
        <WeeklyCalendar childId={childId} token={token} refresh={refresh} compact={readOnly} />
        {!readOnly && (
          <details className="program-add">
            <summary>+ Add activity</summary>
            <EventForm childId={childId} token={token} onCreated={() => setRefresh(value => value + 1)} />
          </details>
        )}
      </div>
      <UpcomingEvents key={childId + ':' + refresh} childId={childId} token={token} />
    </div>
  )
}
