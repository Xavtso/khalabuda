import { recipeFromHtml } from "@/domain/recipes/schema-org";
import { signedFileUrl, storePhoto } from "./files";
import { fetchPublic } from "./page-fetch";

const PAGE_MAX_BYTES = 3 * 1024 * 1024;
const IMAGE_MAX_BYTES = 8 * 1024 * 1024;

/**
 * «Вставити посилання»: чернетка рецепта для форми, ще не збережена. Людина перевіряє й зберігає сама.
 * Розмітки schema.org/Recipe немає — found: false, і екран чесно пропонує заповнити самому.
 */
export async function importRecipe(url: string, now: Date) {
  const page = await fetchPublic(url.trim(), { maxBytes: PAGE_MAX_BYTES, accept: /text\/html|application\/xhtml\+xml/i });
  const draft = page ? recipeFromHtml(page.toString("utf8")) : null;
  if (!draft) return { found: false as const };

  const image = draft.image ? await fetchPublic(draft.image, { maxBytes: IMAGE_MAX_BYTES, accept: /^image\//i }) : null;
  const cover = image ? await storePhoto(image, "cover") : null;
  return {
    found: true as const,
    draft: {
      title: draft.title,
      minutes: draft.minutes,
      servings: draft.servings,
      ingredients: draft.ingredients,
      steps: draft.steps,
      cover,
      coverUrl: cover ? signedFileUrl(cover, now) : null,
      sourceUrl: url.trim(),
    },
  };
}
