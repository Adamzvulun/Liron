// The last place the player stood in, sent along with a message (#1515). In memory only, and
// only a place's own name: a screen's title can hold a friend's name.
let last = 'the square';
export const stoodIn = (place: string) => {
  last = place;
};
export const lastPlace = () => last;
