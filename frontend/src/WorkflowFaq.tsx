import { workflowFaq } from './orderGuidance';

export function WorkflowFaq() {
  return (
    <details className="workflow-faq panel">
      <summary>Помощь по заявкам и сдаче работ</summary>
      <div>
        <h2>Частые вопросы</h2>
        {workflowFaq.map((item) => (
          <details key={item.question}>
            <summary>{item.question}</summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </div>
    </details>
  );
}
