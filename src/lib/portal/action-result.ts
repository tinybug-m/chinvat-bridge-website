/** The answer every portal and admin form action returns, shown as the form's status line. */
export type ActionResult = { status: "success"; message: string } | { status: "error"; message: string } | null;

export const ok = (message: string): ActionResult => ({ status: "success", message });
export const fail = (message: string): ActionResult => ({ status: "error", message });
