/** What members can tell us about from the app. It ends up in the public list at GitHub, see docs/feedback.md. */
export const feedbackKinds = ['bug', 'idea'] as const
export type FeedbackKind = (typeof feedbackKinds)[number]

export const longestFeedback = 1000
