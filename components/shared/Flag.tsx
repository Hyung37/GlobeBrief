/* eslint-disable @next/next/no-img-element -- tiny local SVGs; next/image adds nothing here */
import { countryName } from "@/lib/countries";

/** Local 3:2 flag (public/flags, country-flag-icons MIT). Decorative unless `label` is set. */
export function Flag({ code, className = "h-4 w-6", label = false, lang = "ko" }: { code: string; className?: string; label?: boolean; lang?: "ko" | "en" }) {
  return (
    <img
      src={`/flags/${code}.svg`}
      alt={label ? (lang === "en" ? `Flag of ${countryName(code, "en")}` : `${countryName(code, "ko")} 국기`) : ""}
      aria-hidden={label ? undefined : true}
      loading="lazy"
      className={`${className} rounded-[3px] object-cover ring-1 ring-black/10`}
    />
  );
}
