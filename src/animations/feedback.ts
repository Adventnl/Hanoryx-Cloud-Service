/// <reference types="vite/client" />
function feedback(event: MouseEvent) {
  const control =
    event.target instanceof Element &&
    event.target.closest("button:not(:disabled), a, [role=button], [role=tab]");
  if (!control || matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;

  control.animate([{ transform: "scale(.97)" }, { transform: "scale(1)" }], {
    duration: 150,
    easing: "ease-out",
  });
}

document.addEventListener("click", feedback, true);

if (import.meta.hot)
  import.meta.hot.dispose(() =>
    document.removeEventListener("click", feedback, true),
  );
