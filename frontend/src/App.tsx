import { useState } from "react";

const teammates = [
  { id: "1", name: "Jordan Reyes", status: "In progress" },
  { id: "2", name: "Alex Santos", status: "Not started" },
  { id: "3", name: "Mika Torres", status: "Not started" },
];

export default function App() {
  const [selectedId, setSelectedId] = useState("1");

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">P</span>
          <span>PeerTrack</span>
        </div>
        <button className="profile-button" type="button" aria-label="Open profile menu">
          JR
        </button>
      </header>

      <main className="workspace">
        <aside className="sidebar" aria-label="Evaluation teammates">
          <p className="eyebrow">Technopreneurship 2</p>
          <h1>Team evaluation</h1>
          <div className="cycle-status">
            <span className="status-dot" aria-hidden="true" />
            Open until Dec 18
          </div>

          <nav className="teammate-list">
            {teammates.map((teammate) => (
              <button
                className={selectedId === teammate.id ? "teammate active" : "teammate"}
                key={teammate.id}
                type="button"
                onClick={() => setSelectedId(teammate.id)}
              >
                <span>{teammate.name}</span>
                <small>{teammate.status}</small>
              </button>
            ))}
          </nav>
        </aside>

        <section className="evaluation-panel" aria-live="polite">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Evaluating teammate</p>
              <h2>{teammates.find((item) => item.id === selectedId)?.name}</h2>
            </div>
            <span className="saved-state">Draft not saved</span>
          </div>

          <div className="category-tabs" role="tablist" aria-label="Evaluation categories">
            <button className="active" type="button" role="tab" aria-selected="true">Documentation</button>
            <button type="button" role="tab" aria-selected="false">Software</button>
            <button type="button" role="tab" aria-selected="false">Research</button>
          </div>

          <div className="question-card">
            <p className="question-count">Question 1 of 10</p>
            <h3>Approved rubric questions will appear here</h3>
            <p className="muted">
              Administrators must enter and approve the institutional question set before publication.
            </p>
            <fieldset>
              <legend>Rating</legend>
              <div className="rating-grid">
                {Array.from({ length: 10 }, (_, index) => index + 1).map((rating) => (
                  <label key={rating}>
                    <input type="radio" name="rating" value={rating} />
                    <span>{rating}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="panel-actions">
            <button className="button secondary" type="button">Previous</button>
            <button className="button primary" type="button">Save and continue</button>
          </div>
        </section>
      </main>
    </div>
  );
}
