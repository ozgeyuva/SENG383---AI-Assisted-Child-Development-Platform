const { getAccessibleDocument } = require('../db/documentAccess');

function collectAccessibleRecords(db, { childId, userId, weekStart, weekEnd }) {
    const tasks = db.prepare(`
        SELECT tasks.id, tasks.title, tasks.description, tasks.category,
               tasks.due_date, tasks.status
        FROM tasks
        JOIN children ON children.id = tasks.child_id
        JOIN users AS account ON account.id = @userId
        WHERE tasks.child_id = @childId
          AND tasks.due_date BETWEEN @weekStart AND @weekEnd
          AND (
            (account.role = 'parent' AND children.parent_id = account.id)
            OR (
              account.role = 'specialist' AND tasks.assigned_by = account.id
              AND EXISTS (
                SELECT 1 FROM child_specialist_links AS links
                WHERE links.child_id = tasks.child_id
                  AND links.specialist_id = account.id
              )
            )
          )
        ORDER BY tasks.due_date, tasks.id
    `).all({ userId, childId, weekStart, weekEnd }).map(task => ({
        type: 'task',
        id: task.id,
        date: task.due_date,
        title: task.title,
        category: task.category,
        status: task.status,
        text: task.description
    }));

    const events = db.prepare(`
        SELECT id, title, event_date, event_time, category
        FROM events
        WHERE child_id = ? AND event_date BETWEEN ? AND ?
        ORDER BY event_date, event_time, id
    `).all(childId, weekStart, weekEnd).map(event => ({
        type: 'event',
        id: event.id,
        date: event.event_date,
        title: event.title,
        category: event.category,
        time: event.event_time
    }));

    const observations = db.prepare(`
        SELECT id, observation_date, title, development_area, observation_text, author_type
        FROM observations
        WHERE child_id = ? AND observation_date BETWEEN ? AND ?
        ORDER BY observation_date, id
    `).all(childId, weekStart, weekEnd).map(observation => ({
        type: 'observation',
        id: observation.id,
        date: observation.observation_date,
        title: observation.title,
        category: observation.development_area,
        author_type: observation.author_type,
        text: observation.observation_text
    }));

    const documents = db.prepare(`
        SELECT id
        FROM documents
        WHERE child_id = ? AND date(uploaded_at) BETWEEN ? AND ?
        ORDER BY uploaded_at, id
    `).all(childId, weekStart, weekEnd)
        .map(row => getAccessibleDocument(db, row.id, userId))
        .filter(Boolean)
        .map(document => ({
            type: 'document',
            id: document.id,
            date: document.uploaded_at.slice(0, 10),
            title: document.original_name,
            category: document.category
        }));

    return [...tasks, ...events, ...observations, ...documents]
        .sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type) || a.id - b.id);
}

module.exports = { collectAccessibleRecords };
