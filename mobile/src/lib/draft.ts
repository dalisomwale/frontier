// The first sign-up step's details, handed to the transporter steps in
// memory (never in the screen address, which would show the password).
export type SignupDraft = { name: string; phone: string; email: string; password: string };
let draft: SignupDraft | null = null;
export const setSignupDraft = (d: SignupDraft | null) => { draft = d; };
export const getSignupDraft = () => draft;
