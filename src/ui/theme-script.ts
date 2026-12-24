/** Shared by the server layout and the browser code in theme.ts. */
export const THEME_KEY = "arnor.theme";

/** Runs before first paint, so a dark-mode user never sees a white flash. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="dark")document.documentElement.dataset.theme="dark"}catch{}`;
