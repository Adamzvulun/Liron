// The module vite.config.ts builds from places.json (#1047).
declare module 'virtual:places-startup' {
  type Json = typeof import('../../assets/places/places.json');
  const places: Record<
    keyof Json,
    { ground: string; pictures: { file: string; width: number; height: number }[] }
  >;
  export default places;
  export const squareStage: Json['square'] extends { stage: infer Stage } ? Stage : null;
}
