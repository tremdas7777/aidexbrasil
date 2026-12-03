import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { getMetaPixelId } from "@/lib/meta.functions";
import { configureMetaPixel, metaTrack } from "@/lib/meta-pixel";

/** Carrega o pixel com o ID salvo no /admin e envia PageView a cada troca de página. */
export function useMetaPixel() {
  const path = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    if (path.startsWith("/admin")) return;
    let canceled = false;
    const refresh = () => {
      void getMetaPixelId()
        .then((r) => {
          if (!canceled) {
            configureMetaPixel(r.enabled, r.pixelId);
            if (r.enabled) metaTrack("PageView", undefined, path);
          }
        })
        .catch(() => { if (!canceled) configureMetaPixel(false); });
    };
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => { canceled = true; clearInterval(timer); };
  }, [path]);

  useEffect(() => {
    if (path.startsWith("/admin")) return;
    metaTrack("PageView", undefined, path);
  }, [path]);
}
