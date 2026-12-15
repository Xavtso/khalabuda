import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Халабуда",
    short_name: "Халабуда",
    description: "Справи, покупки, кухня й календар на всіх удома",
    lang: "uk",
    start_url: "/",
    display: "standalone",
    background_color: "#F2F2F6",
    theme_color: "#F2F2F6",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
