import archivo400 from '../../../assets/fonts/archivo-0.ttf?url';
import archivo500 from '../../../assets/fonts/archivo-1.ttf?url';
import archivo600 from '../../../assets/fonts/archivo-2.ttf?url';
import archivo700 from '../../../assets/fonts/archivo-3.ttf?url';
import archivoNarrow400 from '../../../assets/fonts/archivo-narrow-0.ttf?url';
import archivoNarrow500 from '../../../assets/fonts/archivo-narrow-1.ttf?url';
import archivoNarrow600 from '../../../assets/fonts/archivo-narrow-2.ttf?url';
import archivoNarrow700 from '../../../assets/fonts/archivo-narrow-3.ttf?url';
import bricolage400 from '../../../assets/fonts/bricolage-grotesque-0.ttf?url';
import bricolage500 from '../../../assets/fonts/bricolage-grotesque-1.ttf?url';
import bricolage600 from '../../../assets/fonts/bricolage-grotesque-2.ttf?url';
import bricolage700 from '../../../assets/fonts/bricolage-grotesque-3.ttf?url';
import dmSans400 from '../../../assets/fonts/dm-sans-0.ttf?url';
import dmSans500 from '../../../assets/fonts/dm-sans-1.ttf?url';
import dmSans600 from '../../../assets/fonts/dm-sans-2.ttf?url';
import dmSans700 from '../../../assets/fonts/dm-sans-3.ttf?url';
import type { ContentAssetId } from '../model';
import { cssString, fontKey, registeredFamily, type FontRequirement } from './fontRequirement';

// DM Sans and Bricolage Grotesque also appear in src/styles/fonts.css for the app UI.
// Archivo is only used by artwork.
const bundled = new Map([
  ['Archivo', [archivo400, archivo500, archivo600, archivo700] as const],
  [
    'Archivo Narrow',
    [archivoNarrow400, archivoNarrow500, archivoNarrow600, archivoNarrow700] as const,
  ],
  ['DM Sans', [dmSans400, dmSans500, dmSans600, dmSans700] as const],
  ['Bricolage Grotesque', [bricolage400, bricolage500, bricolage600, bricolage700] as const],
]);

export const bundledFontFamilies = [...bundled.keys()];

export function sceneFontSource(
  font: FontRequirement,
  assetUrls: ReadonlyMap<ContentAssetId, string>,
) {
  const weights = [400, 500, 600, 700] as const;
  const index = weights.findIndex((weight) => weight >= font.weight);
  const faceIndex = index === -1 ? weights.length - 1 : index;
  const url = font.assetId
    ? assetUrls.get(font.assetId)
    : bundled.get(
        bundledFontFamilies.find((family) => family.toLowerCase() === font.family.toLowerCase()) ??
          '',
      )?.[faceIndex];
  return {
    url,
    family: registeredFamily(font),
    weight: font.assetId ? 'normal' : String(weights[faceIndex]),
  };
}

type Face = Pick<FontFace, 'load'>;

interface FontLoaderOptions {
  createFace?: (family: string, source: string, descriptors: FontFaceDescriptors) => Face;
  fontSet?: { add(face: FontFace): unknown };
}

export type FontLoadResult =
  | { font: FontRequirement; status: 'loaded' }
  | { font: FontRequirement; status: 'failed'; error: string };

export type SceneFonts = ReadonlyMap<string, FontLoadResult>;

export async function loadFonts(
  requirements: Iterable<FontRequirement>,
  assetUrls: ReadonlyMap<ContentAssetId, string>,
  {
    createFace = (family, source, descriptors) => new FontFace(family, source, descriptors),
    fontSet = typeof document === 'undefined' ? undefined : document.fonts,
  }: FontLoaderOptions = {},
): Promise<SceneFonts> {
  const requests = new Map(Array.from(requirements, (font) => [fontKey(font), font]));
  const faces = new Map<string, Promise<void>>();

  const results = await Promise.all(
    Array.from(requests, async ([key, font]): Promise<[string, FontLoadResult]> => {
      try {
        const { url, family, weight } = sceneFontSource(font, assetUrls);
        if (!url) {
          throw new Error(
            font.assetId
              ? `Missing font asset ${font.assetId}`
              : `No bundled font for ${font.family}`,
          );
        }

        const faceKey = JSON.stringify([family.toLowerCase(), weight, url]);
        let loading = faces.get(faceKey);
        if (!loading) {
          loading = (async () => {
            if (!fontSet) throw new Error('FontFaceSet is unavailable');
            const face = createFace(family, `url(${cssString(url)})`, { weight });
            fontSet.add(await face.load());
          })();
          faces.set(faceKey, loading);
        }
        await loading;
        return [key, { font, status: 'loaded' }];
      } catch (error) {
        return [
          key,
          { font, status: 'failed', error: error instanceof Error ? error.message : String(error) },
        ];
      }
    }),
  );
  return new Map(results);
}
