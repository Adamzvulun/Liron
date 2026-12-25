// How Decorate says what is the keeper's sample (#1249), in words, as the Wardrobe does.
import './sample-mark.css';

export const SampleMark = () => <span className="sample-mark">Sample</span>;

export const SampleNote = ({ roof }: { roof?: boolean }) => (
  <p className="sample-note">
    {roof
      ? 'This roof is a sample. What you set out here stays on this device, and friends don’t see it.'
      : 'What’s marked “Sample” isn’t yours yet. It stays on this device, and friends don’t see it.'}
  </p>
);
