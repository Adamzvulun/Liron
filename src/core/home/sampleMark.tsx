// How Decorate says what is the keeper's sample (#1249), in words, as the Wardrobe does.
import './sample-mark.css';

export const SampleMark = () => <span className="sample-mark">Sample</span>;

export const SampleNote = () => (
  <p className="sample-note">
    What’s marked “Sample” isn’t yours yet. It stays on this device, and friends don’t see it.
  </p>
);
