import { StrictMode, useEffect, useRef, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { MosaicProvider } from "@mosaic/ui";
import { HomePage } from "./HomePage";
import { lessonHref, lessons } from "./lessons";
import "./styles.css";
import "@mosaic/ui/styles.css";
import "./shell.css";

/** Lessons live at #/lessons/<id>, so links and the browser's Back button work without a server. */
function useRoute() {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("hashchange", onChange);
      return () => window.removeEventListener("hashchange", onChange);
    },
    () => window.location.hash,
  );
}

function MosaicApp() {
  const route = useRoute();
  const lessonId = route.match(/^#\/lessons\/([a-z0-9-]+)$/)?.[1];
  const index = lessons.findIndex((lesson) => lesson.id === lessonId);
  const lesson = lessons[index];
  const next = lesson && lessons.length > 1 ? lessons[(index + 1) % lessons.length] : undefined;
  const main = useRef<HTMLDivElement>(null);
  const isFirstPage = useRef(true);

  useEffect(() => {
    document.title = lesson ? `${lesson.title} | Mosaic` : "Mosaic";
    if (isFirstPage.current) {
      isFirstPage.current = false;
      return;
    }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [lesson]);

  return (
    <div className="shell">
      <header className="shell-bar">
        <a className="shell-brand" href="#/"><svg viewBox="0 0 22 22" aria-hidden="true"><rect width="10" height="10" rx="2.5" fill="#efcf94" /><rect x="12" width="10" height="10" rx="2.5" fill="#bbd7ee" /><rect y="12" width="10" height="10" rx="2.5" fill="#a8d5be" /><rect x="12" y="12" width="10" height="10" rx="2.5" fill="#ecb3aa" /></svg>Mosaic</a>
        <nav aria-label="Main">
          {lesson && <a href="#/">All lessons</a>}
          <a href="https://github.com/mdgspace/mosaic" target="_blank" rel="noreferrer">GitHub</a>
        </nav>
      </header>

      <div key={lesson?.id ?? "home"} ref={main} tabIndex={-1} className="shell-main">
        {lesson ? lesson.render() : <HomePage isMissing={lessonId !== undefined} />}
      </div>

      {next && <a className="shell-next" href={lessonHref(next.id)}><span>Next lesson</span><strong>{next.title}</strong></a>}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><MosaicProvider mode="light"><MosaicApp /></MosaicProvider></StrictMode>,
);
