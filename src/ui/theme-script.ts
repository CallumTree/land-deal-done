/** Shared by the server layout and the browser code in theme.ts. */
export const THEME_KEY = "arnor.theme";

/** The page arrives dark. This runs before first paint, so somebody who chose light never sees it flash. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="light")document.documentElement.dataset.theme="light"}catch{}`;
