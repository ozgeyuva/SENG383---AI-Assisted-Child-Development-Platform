import TaskIcon from './TaskIcon'

export default function CategoryCompletion({ statistics }) {
  return <section className="statistics-panel statistics-subjects" aria-label="Completion Rate by Subject">
    <h2>Completion Rate by Subject</h2>
    {statistics ? <ul className="statistics-category-list">
      {statistics.categories.map(item => <li key={item.category} aria-label={item.category}>
        <span className="statistics-category-icon" data-category={item.category} aria-hidden="true">
          <TaskIcon name={item.category === 'Academic' ? 'calendar' : item.category === 'Health' ? 'leaf' : item.category === 'Social-Emotional' ? 'heart' : 'star'} size={24} />
        </span>
        <div className="statistics-category-content"><div className="statistics-category-heading"><strong>{item.category}</strong>
          <span className="statistics-category-count"><span className="sr-only">{item.category} tasks completed: </span><span>{item.completedTasks} / {item.totalTasks}</span></span></div>
          {item.completionRate === null ? <span className="statistics-category-track" aria-hidden="true" /> :
            <span className="statistics-category-track" role="progressbar" aria-label={item.category + ' completion'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.completionRate}>
              <span data-category={item.category} style={{ width: item.completionRate + '%' }} />
            </span>}
        </div>
        <span className="statistics-category-rate">{item.completionRate === null ? 'N/A' : item.completionRate + '%'}</span>
      </li>)}
      {!statistics.categories.length && <li>No categories available.</li>}
    </ul> : <div className="statistics-unavailable">Category statistics are unavailable.</div>}
  </section>
}
