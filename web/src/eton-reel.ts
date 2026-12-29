import './fonts.css';
import { eton } from './eton';

// One big Eton on paper, used for the intro and end of the demo video. The video
// script reaches him through window.friend.
const slot = document.getElementById('slot')!;
const friend = eton(slot, () => 0, () => false, () => {}, () => true);
friend.show('Neutral', 0);
(window as unknown as { friend: typeof friend }).friend = friend;
