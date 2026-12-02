export const reportCategories = [
  { value: 'general_feedback', label: 'General feedback' },
  { value: 'bug_report', label: 'Bug report' },
  { value: 'technical_issue', label: 'Technical issue' },
  { value: 'exercise_info', label: 'Incorrect exercise information' },
  { value: 'account_login', label: 'Account or login problem' },
  { value: 'workout_tracking', label: 'Workout tracking problem' },
  { value: 'feature_request', label: 'Feature request' },
  { value: 'other', label: 'Other concern' },
]

export const reportStatuses = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
]

export function reportCategoryLabel(value) {
  return reportCategories.find((category) => category.value === value)?.label || value
}
