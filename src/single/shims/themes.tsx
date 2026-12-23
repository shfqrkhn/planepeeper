// The part of @wrksz/themes the app uses: a class on the root element.
function setTheme(theme: string): void {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme !== "dark");
  root.style.colorScheme = theme === "dark" ? "dark" : "light";
}

const api = { setTheme };

export function useTheme() {
  return api;
}
