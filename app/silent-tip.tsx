"use client";
import { useEffect, useState } from "react";
import { isAppleTouch } from "@/lib/speech";

// On iPhone the silent switch can mute "Hear it" even though nothing looks wrong. Shown only there.
export function SilentTip() {
  const [show, setShow] = useState(false);
  // Whether this is an iPhone is only known in the browser, after the first render.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setShow(isAppleTouch()); }, []);
  if (!show) return null;
  return (
    <p className="silent-tip">
      No sound on iPhone? Turn the silent switch off (or Silent Mode in Control Centre) and turn the volume up.
    </p>
  );
}
