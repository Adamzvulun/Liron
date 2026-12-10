// "Hear W": plays the letter W (· − −) in Morse, only when tapped (#701).
// One letter is three tones, so they're scheduled here rather than loading the app's player.
const button = document.getElementById('hear-morse');
const DOT = 1.2 / 20; // seconds: one dot at 20 words a minute, the app's real speed.
const W = [1, 3, 3]; // dot, dash, dash, in dots
const RAMP = 0.005; // click-free rise and fall, as in the app
let ctx;
let playing; // a second tap restarts W rather than overlapping it

if (button && 'AudioContext' in window) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') await ctx.resume();
    const osc = ctx.createOscillator();
    const key = ctx.createGain();
    osc.frequency.value = 600;
    key.gain.value = 0;
    let at = ctx.currentTime + 0.05;
    for (const dots of W) {
      const off = at + dots * DOT;
      key.gain.setValueAtTime(0, at);
      key.gain.linearRampToValueAtTime(0.4, at + RAMP);
      key.gain.setValueAtTime(0.4, off - RAMP);
      key.gain.linearRampToValueAtTime(0, off);
      at = off + DOT;
    }
    playing?.stop();
    playing = osc;
    osc.connect(key).connect(ctx.destination);
    osc.start();
    osc.stop(at);
  });
}
