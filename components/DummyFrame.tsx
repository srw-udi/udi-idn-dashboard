"use client";
// The draft's dummy tabs inside the app shell. The draft is loaded once; moving
// between /map, /projects, … only changes its #view, so it never reloads. The
// frame grows with its content, so the page scrolls as one.
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

export function DummyFrame({ lang, title }: { lang: "en" | "ko"; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const path = usePathname();
  const router = useRouter();
  const view = path.slice(1);
  const [src] = useState(() => `/embed/dummy?lang=${lang}#${view}`);   // first view only
  const [height, setHeight] = useState(900);

  // Address bar → frame
  useEffect(() => {
    const w = ref.current?.contentWindow;
    if (w && w.location.hash.slice(1) !== view) w.location.hash = view;
  }, [view]);

  // Frame → address bar (a link inside the draft opened another tab)
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.type !== "idn-view") return;
      if (`/${e.data.view}` !== location.pathname) router.push(`/${e.data.view}`);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [router]);

  // Height follows the draft's content
  const onLoad = () => {
    const doc = ref.current?.contentDocument;
    if (!doc) return;
    const fit = () => setHeight(doc.body.scrollHeight);
    fit();
    new ResizeObserver(fit).observe(doc.body);
  };

  return <iframe ref={ref} src={src} title={title} onLoad={onLoad} className="dummy-frame" style={{ height }} />;
}
