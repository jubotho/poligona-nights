/**
 * THE STORY'S PICTURES: what each shows. Drawn by `npm run story-art -- <name>` in the news'
 * one style (`STYLE`, scripts/whatsnew/picture.ts), looked at by a person, then kept in git.
 * A character's looks are written once, in `LOOKS`; their portrait is drawn first and given to
 * every scene they are in, so they stay the same person through the whole story.
 * The cars are the stars (the owner): big, low, near the camera, wherever a scene has a street.
 */
export const LOOKS = {
  kiro: 'KIRO: about 35, very broad jaw, slicked-back black hair, black goatee, black sunglasses, a small old scar through one eyebrow, dark burgundy leather jacket over a black shirt, thick gold chain',
  stoyan: 'STOYAN: about 80, broad weathered face with deep wrinkles, thick white moustache, square glasses, a brown-grey flat cap, a mole on the cheek, a worn dark green work jacket over a beige shirt, the bearing of an old commander',
  mira: 'MIRA: about 22, narrow face, long dark violet hair under a black beanie, small earring, dark charcoal technical jacket over a bright cyan top, a calm half-smile that knows more than you',
  dusk: 'DUSK: about 50, tall and thin, a long narrow face, silver-white hair combed straight back, pale eyebrows, small round rimless glasses, a silver quilted vest over a white turtleneck, the calm thin smile of a man who has never queued for anything',
  ribar: 'RIBAR: about 70, a sun-browned deeply lined face, grey stubble, an olive fishing cap, an olive canvas vest with many pockets over a faded checked shirt, the patience of a man who has caught nothing in thirty years',
  doncho: 'DONCHO: about 25, a round friendly face, curly brown hair under an orange courier cap, light stubble, an orange courier jacket over a dark grey T-shirt, the blank look of a man who never asks what is in the parcel',
  zhoro: 'ZHORO: about 42, a long suspicious face, slicked black hair under a moss-green beanie, a pointed van Dyke beard, square glasses, a brown jacket over a cream shirt, the look of a man who has photographed every pothole in the district and filed it',
  dyado: 'DYADO: about 78, a thin stubborn face, big ears, thick grey eyebrows, a white moustache, round glasses, bald, a knitted grey vest over a white shirt buttoned to the top, the look of a man who has written down every number plate since 1974',
} as const;
export type Who = keyof typeof LOOKS;

export type Piece = { kind: 'portrait'; who: Who; detail: string } | { kind: 'scene'; who: Who[]; scene: string };

/** By the name the game's data uses (`art` of a character, `cover` and `finale` of a mission). */
export const PIECES: Record<string, Piece> = {
  'face-kiro': { kind: 'portrait', who: 'kiro', detail: 'Arms folded, a cold stare. The one absurd detail: a neatly ironed checked handkerchief in his jacket pocket.' },
  'face-stoyan': { kind: 'portrait', who: 'stoyan', detail: 'Chin up, a stern look straight at the viewer. The one absurd detail: a huge ring of keys for every door of the block hangs on his chest like a medal.' },
  'face-mira': { kind: 'portrait', who: 'mira', detail: 'The one absurd detail: the big antenna of the home-made radio on her shoulder has a knitted cosy.' },
  'face-dusk': { kind: 'portrait', who: 'dusk', detail: 'A polite thin smile straight at the viewer. The one absurd detail: he holds a tiny paper cup of tap water in both hands as carefully as a rare wine.' },
  'face-ribar': { kind: 'portrait', who: 'ribar', detail: 'He looks past the viewer at the water, unimpressed. The one absurd detail: the float on the fishing rod over his shoulder is brand new, still in its shop wrapping.' },
  'face-zhoro': { kind: 'portrait', who: 'zhoro', detail: 'He holds his phone up in both hands, taking a picture of us. The one absurd detail: three more phones hang round his neck on lanyards, all recording.' },
  'face-doncho': { kind: 'portrait', who: 'doncho', detail: 'He holds out a delivery slip to be signed, looking somewhere else. The one absurd detail: the small parcel under his arm is wrapped in a whole roll of brown tape.' },
  'face-dyado': { kind: 'portrait', who: 'dyado', detail: 'Arms crossed, chin out, a small notebook in one hand. The one absurd detail: a huge old padlock hangs round his neck on a string, like a whistle.' },
  'kupeto-cover': {
    kind: 'scene', who: [],
    scene: `HOUR AND SEASON: summer sunset, heat haze. PLACE: the open car park of a big shopping mall beside a wide boulevard, panel blocks behind. CAMERA: on the asphalt, right in front of the bumper, wide lens. WHAT HAPPENS: a blood-red slammed coupe launches out of its parking space towards the viewer, tyres smoking, alarm lights blazing amber, the hero ice-cold at the wheel; far behind, blue and red police lights turn in from the boulevard. The absurd detail: a stack of brand-new shoe boxes still stands on the coupe's roof, perfectly balanced.`,
  },
  'samoletat-cover': {
    kind: 'scene', who: [],
    scene: `HOUR AND SEASON: spring midday, dramatic sky, blossom torn off the trees. PLACE: between the towering panel blocks of a Sofia estate, over a small children's playground. CAMERA: from the asphalt straight up, extreme wide angle. WHAT HAPPENS: a sleek white single-propeller private aeroplane roars terrifyingly low between two blocks, one wing tipped, the hero in the cockpit with a headset; laundry flies off the lines, people on every balcony stare up. Two black tuned sedans skid to a halt below. The absurd detail: an old man at a small table goes on with his backgammon and only holds down his flat cap.`,
  },
  'taksito-cover': {
    kind: 'scene', who: [],
    scene: `HOUR AND SEASON: early summer night just after a storm, steam rising from the asphalt. PLACE: a narrow street between panel blocks, tram wires overhead. CAMERA: a hand's width over the wet asphalt, right in front of the leading car, wide lens. WHAT HAPPENS: a slammed wide-bodied yellow taxi sedan, a blank glowing lamp on its roof, slides sideways straight at the viewer in a wall of spray and sparks, the hero ice-cold at the wheel; right behind it two mean black tuned sedans with dark windows and blazing headlights close in from both sides. The absurd detail: on the taxi's back seat a curly-haired courier in an orange jacket and cap holds a small parcel upright on his knees with both hands and looks calmly at his watch.`,
  },
  'kasata-cover': {
    kind: 'scene', who: ['kiro'],
    scene: `HOUR AND SEASON: autumn night, rain, flying leaves. PLACE: a courtyard between panel blocks with a row of garages. CAMERA: low, from behind the hero's shoulder. WHAT HAPPENS: a stand-off without a touch: the hero stands calm, hands in his pockets; opposite him, leaning on two slammed tuned cars with blazing headlights, wait Kiro and three of his men; a canvas bag lies on the bonnet between them. The absurd detail: on a lit first-floor balcony right above them Kiro's small old mother in a dressing gown stands with folded arms, and Kiro, alone of all, is nervously glancing up at her.`,
  },
  'byagstvo-cover': {
    kind: 'scene', who: ['mira'],
    scene: `HOUR AND SEASON: winter, deep night, snow falling. PLACE: a flat roof of a panel block over the whole snowy city, a forest of antennas and satellite dishes. CAMERA: from the very edge of the roof, looking past her down to the street. WHAT HAPPENS: Mira in the foreground turns the dial of a big home-made radio jammer and magenta and cyan waves burst from it over the city; far below a grey van with the hero at the wheel slides round an icy corner and the police cars behind it lose their way in different directions. The absurd detail: the jammer is built into an old pressure cooker.`,
  },
  'potop-cover': {
    kind: 'scene', who: ['ribar'],
    scene: `HOUR AND SEASON: a still summer dusk, orange sky going violet, midges over the water. PLACE: the shore road of a small city lake in a Sofia estate, panel blocks mirrored in the water, a small white church on the far shore. CAMERA: from the water's edge, very low, wide lens, looking up. WHAT HAPPENS: a big red fire engine of invented design stands slewed across the shore road with its beacons on, the hero ice-cold on its roof at the water monitor, and a huge white arc of water crashes onto a long white refrigerated trailer that pours thick magenta and cyan smoke; steam bursts where the water lands; far behind, police lights turn in from the boulevard. The absurd detail: on a folding chair right beside the trailer Ribar goes on fishing, perfectly dry, and does not look round.`,
  },
  'snimka-cover': {
    kind: 'scene', who: ['zhoro'],
    scene: `HOUR AND SEASON: a clear cold March morning, long blue shadows, the first green on the lawns. PLACE: the lawn before the entrance of a panel block in a Sofia estate, a crooked "keep off the grass" sign without words. CAMERA: over the hero's shoulder, from behind a hedge, wide lens. WHAT HAPPENS: a plain grey van with no lettering stands with all four wheels on the grass; two very tall thin figures in identical grey suits and grey hats, seen from behind, stand at the entrance door, one reading from a glowing tablet, the other sticking a small paper notice on the door; the hero in the black hoodie, ice-cold, sits on a small city scooter and frames them with a phone. The absurd detail: Zhoro hides behind the same hedge next to the hero, photographing the hero.`,
  },
  'payakat-cover': {
    kind: 'scene', who: ['dyado'],
    scene: `HOUR AND SEASON: a blazing July noon, hard short shadows, heat haze. PLACE: a yard between panel blocks in a Sofia estate, a row of rusty tin garages. CAMERA: from the ground beside the tow truck's rear wheel, wide lens, looking up. WHAT HAPPENS: a yellow tow truck of invented design holds high on its crane a futuristic electric pickup truck built like folded paper: one sharp triangular wedge of flat mirror-bright stainless steel panels with hard creases, no curves, NO grille, NO round lamps, only one thin white light strip across the nose, a covered bed, no badge anywhere, big black wheels hanging in the air; the hero in the black hoodie works the crane's levers at the side of the tow truck, ice-cold, not smiling, not looking at us; at the far end of the yard a second tow truck with flashing beacons turns in, too late. The absurd detail: Dyado stands in front of his garage door and calmly writes the number plate of the pickup hanging in the air into his notebook.`,
  },
  'kasata-finale': {
    kind: 'scene', who: ['stoyan'],
    scene: `HOUR AND SEASON: autumn dawn after the rain, violet sky, golden leaves stuck to the wet ground. PLACE: in front of the open entrance of a panel block. CAMERA: from the ground, wide lens. WHAT HAPPENS: Stoyan stands like a victorious general on the entrance steps, the canvas bag full of plain bundled banknotes open at his feet, and shakes hands with the hero; neighbours look on proudly from their balconies; the hero's slammed tuned car stands steaming at the kerb. The absurd detail: through the open door behind them the old lift is stuck halfway between two floors, and a neighbour with a shopping net waits inside it with perfect dignity.`,
  },
};
