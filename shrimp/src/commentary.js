// Commentary: two voices who take shrimp boxing with complete seriousness.
// It reads simulation events and uses its own seeded generator, so it never
// changes the fight.

import { RNG, hash32 } from './rng.js';

export const VOICES = {
  pbp: 'Percival Gant',
  col: 'Mother Cuddy Rusk',
};

// A combo's count in words, as the booth says it ("a three piece").
const PIECES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const MOVE_NAMES = {
  jab: ['jab', 'short claw', 'poke'],
  haymaker: ['haymaker', 'big right claw', 'roundhouse'],
  uppercut: ['uppercut', 'crusher from below', 'shovel hook'],
  snap: ['snap', 'cavitation shot', 'pistol claw'],
  charge: ['charge', 'ram'],
  grab: ['grab'],
  pounce: ['pounce', 'leap'],
  // Moves v1.
  cutter: ['cutter', 'small claw', 'snippers'],
  sweep: ['tail-whip', 'sweep'],
  swarm: ['swarm'],
  poke: ['eyestalk poke'], yank: ['antenna yank'], legpull: ['leg pull'], latehit: ['late hit', 'cheap shot'],
  spike: ['spike'],
};

const REGION_LINES = {
  'Gullmarch': ['They have done this in Gullmarch cellars since before there was a Quay to do it under.', 'Gullmarch money is very quiet tonight. That usually means it is very large.'],
  'Bayou Black': ['Win or lose, Bayou Black will be cooking the loser.', 'The Bayou Black section has brought a pot. A big one.'],
  'Iskar': ['The Iskar faithful are trying to fight the water.', 'In Iskar the crowd fights the shrimp. Tonight they have been asked not to.'],
  'Bell Sound': ['Bell Sound has brought a sound system and nobody has had the courage to stop them.', 'There is a dance-off breaking out among the Bell Sound supporters.'],
  'Longacre': ['In Longacre they wrestle their own shrimp before breakfast.', 'A Longacre man tells me he once wrestled a lobster for a fence post.'],
  'Orra Lakes': ['Orra Lakes runs the book on this one. Allegedly.', 'A gentleman from Orra Lakes at the back table has not blinked since the bell.'],
  'Old Keep': ['Old Keep disapproves of all this, and has bought the best seats.', 'A strongly worded letter from Old Keep will follow, I am sure.'],
  'Altair': ['The owner is watching from the yacht, I am told.', 'Altair money. The family astrologer said tonight was auspicious.'],
  'Blue Sky Coast': ['Blue Sky Coast has sent a man who wants to fight the winner.', 'The Blue Sky contingent are chanting "skill issue" at the water.'],
  'Myrcene Heights': ['There is a petition from Myrcene Heights to free both fighters.', 'Myrcene Heights says the score is a construct. The judges disagree.'],
  'Willis Hollows': ['Somebody from Willis Hollows is already drafting a twelve-page critique of the footwork.', 'Willis Hollows is taking notes. Footnotes, mostly.'],
  'Saint Orisonne': ['Saint Orisonne will tell you it was better in eighty-six.', 'In Saint Orisonne this is regarded as the only real sport left.'],
};

const LINES = {
  bell: {
    pbp: ['{A} of {OA} in the east corner. {B} of {OB} in the west. The basin is still. And there is the bell.',
      'The water is drawn, the salt is checked, and the referee has the net. {A} against {B}. We are underway.',
      'Ladies and gentlemen, from {VENUE}: {A}, {SA}, against {B}, {SB}. Bell.'],
    col: ['I saw {A}\'s handler feed it a whole mussel this morning. That is preparation, Percival.',
      'Everybody talks about the claws. Nobody talks about the tail. The tail is where fights are won.',
      'I have been coming to this basin for forty years and I have never seen water this tense.'],
  },
  matchup: {
    shrimpVlobster: ['Giving away four and a half times the body weight. {S} will need the snapper and the legs tonight.',
      'The {L} only needs to land once. The shrimp needs to land all night.'],
    same: ['Two {SAS}. No excuses, no tricks of the body. This is about heart.',
      'Like against like. Whoever wants it more.'],
    crayVlobster: ['The crayfish will want to get inside and wrestle. The lobster will want it out at the end of that crusher.'],
    shrimpVcray: ['Speed against grip. If the crayfish gets hold, the shrimp is going on a journey.'],
  },
  jab: { pbp: ['{A} with the {M}.', 'Short, sharp {M} from {A}.', '{A} pecks at {B}. Good honest work.', '{A} finds {B} with the {M}.', 'Another {M} from {A}.'] },
  big: {
    pbp: ['OH! {A} lands the {M}! {B} felt that in the shell!', 'A tremendous {M} from {A}!', 'That {M} will be talked about in the cellars tonight!', 'What a {M}! {B} is sent spinning!'],
    col: ['That is a shell-rattler. You could hear it from the stairs.', 'You do not train for that. You just hope it misses.', 'That will loosen a molt early.'],
  },
  counter: { pbp: ['Countered! {A} caught {B} loading up!', '{B} telegraphed it and {A} collected the toll!', 'Beautiful timing from {A}, right on the wind-up!'] },
  block: { pbp: ['{B} takes it on the claws.', 'Good guard from {B}.', '{B} blocks. Sensible.'] },
  guardbreak: { pbp: ['The guard is broken! {B} has nothing left in the arms!'] },
  whiff: {
    pbp: ['{A} swings at open water!', 'Nothing but brine for {A}.', '{A} misses with the {M} and is wide open!'],
    col: ['You cannot box the ocean, son.', 'The water does not fall down, dear.'],
  },
  snaphit: {
    pbp: ['CRACK! The snapper from {A}! You could hear that at the cellar door!', '{A} pops the snapper and {B} is rattled!', 'The cavitation shot from {A}! There was a spark in the water!'],
    col: ['That is a bubble collapsing at the temperature of the sun, Percival. Roughly.', 'Lovely snap. Proper wrist on it.'],
  },
  snapmiss: { pbp: ['{A} cracks the water and hits nothing but bubbles.', 'The snapper from {A}, but {B} was not there.'] },
  grab: { pbp: ['{A} gets hold of {B}!', 'Clinch! {A} has {B} by the {PART}!', 'And {A} has {B} wrapped up!'] },
  grabmiss: { pbp: ['{A} reaches and comes up empty.'] },
  escape: {
    pbp: ['{A} wriggles free!', 'And {A} is out of it! Remarkable flexibility!', '{A} slips the hold!'],
    col: ['Slippery. You want them slippery.'],
  },
  flipescape: { pbp: ['A tail-flip escape from {A}! Textbook, absolutely textbook!'], col: ['That is the oldest move in the sea and it still works.'] },
  squeeze: {
    pbp: ['{A} is squeezing {B}.', 'The claw is closed on {B}. You can hear the shell complaining.', '{A} applies the crush.'],
    col: ['That is not a hug, Percival.'],
  },
  throwspin: { pbp: ['{A} is winding {B} up for a throw!', 'Round and round goes {B}!'] },
  throw: {
    pbp: ['{A} THROWS {B} across the basin!', 'Up and away! {A} hurls {B} like a bad oyster!', 'What a heave from {A}!'],
    col: ['Airmail.', 'Return to sender.'],
  },
  slamrise: { pbp: ['{A} is lifting {B} toward the surface... oh, this could be bad!', '{A} takes {B} upward! Where is this going?'] },
  slam: {
    pbp: ['SLAM! {A} drives {B} into the sand!', 'Oh my word. {A} has planted {B} into the floor of the basin!', 'THE SAND! {B} has been put through the sand by {A}!'],
    col: ['That is a Bayou Black suplex, that is. My grandmother did that to a bishop.', 'They will be finding bits of {B}\'s dignity in the gravel for a week.', 'I felt that in my knees.'],
  },
  wallhit: {
    pbp: ['{B} goes into the glass!', 'Into the wall! {B} bounces off the glass!', '{B} has been redecorated into the side of the tank!'],
    col: ['The glass is rated for this. The {SB} is not.', 'That is why we do not use the cheap tanks.'],
  },
  floorhit: { pbp: ['{B} hits the sand hard!', 'Face-first into the gravel for {B}!'] },
  selfwall: {
    pbp: ['{B} has charged straight into the glass. Nobody touched {B}.', 'Oh dear. {B} has found the wall without any help.'],
    col: ['Happens to the best of them. Mostly to the worst of them.'],
  },
  ram: { pbp: ['{A} rams {B} head-on!', 'A full-speed charge from {A}! Shell on shell!', '{A} goes through {B} like a barge!'] },
  bowl: { pbp: ['{A} goes flying into {B}! Skittles!'] },
  tailflip: { pbp: ['{A} tail-flips out of trouble.', 'Whoosh! {A} backs off at speed.', '{A} is gone, backwards, like a cork.'] },
  stunned: {
    pbp: ['{A} is dazed! Out on its feet, all ten of them!', '{A} does not know which basin it is in!', '{A} is wobbling!'],
    col: ['The lights are on but the shrimp is not home.', 'Somebody count its legs. I want to know they are all still there.'],
  },
  knockdown: {
    pbp: ['DOWN GOES {B}! DOWN GOES {B}!', '{B} is face-first in the sand! The referee starts the count!', 'And {B} is DOWN! {A} has put {B} on the sand!'],
    col: ['Flat on its face. Feelers in the gravel. Not a good look.', 'Get up, {B}. Get up. Think of the money.'],
  },
  count: { pbp: ['{N}...'] },
  getup: {
    pbp: ['{A} is up! {A} rights itself at {N}!', 'Up at {N}! {A} wants more!'],
    col: ['Heart. That is heart, Percival. You cannot breed that. Well, you can, but it is expensive.', 'Back on its legs. All of them.'],
  },
  fight: { pbp: ['The referee waves them back together.'] },
  gassed: { pbp: ['{A} is running on fumes.', '{A} is blowing hard.'], col: ['Gills going like a washing line.', 'That is the cost of all those early swings.'] },
  display: { pbp: ['{A} spreads the claws for the crowd!', '{A} is showboating!'], col: ['The {OA} faithful love that.', 'Disgraceful. I love it.'] },
  armor: { pbp: ['{A} walks straight through it!', '{A} does not even blink.'], col: ['Like throwing peas at a church.'] },
  encourage: {
    fwd: ['The {C} corner is screaming "Get in there!"', '"Go on! Hit it!" from the {C} corner.'],
    back: ['The {C} corner wants patience: "Box clever!"', '"Use your tail!" from the {C} corner.'],
    up: ['"Get above it!" from the {C} corner.', 'The {C} corner is pointing at the ceiling.'],
    down: ['"Take it to the sand!" from the {C} corner.', 'The {C} corner wants it on the floor.'],
  },
  ringout: {
    pbp: ['OUT! {B} is over the line and out of the ring! {A} wins by ring-out!', 'Gone! {A} sends {B} clean out of the ring! That is the fight!', '{B} is out! Wholly out! The referee waves it off: {A} by ring-out!'],
    col: ['Nobody hurt, nobody counted, and nobody is arguing. Out is out.', 'That is the cheapest way to lose and the dearest way to win.', 'They will be talking about that one down the docks for years.'],
  },
  selfout: {
    pbp: ['Oh no! {B} has gone out all on its own! {A} wins by ring-out without lifting a claw!', '{B} has swum itself out of the ring! Disaster for the {SB}!'],
    col: ['You cannot coach that out of them. Some of them just forget where they are.', 'That is the most expensive mistake in the basin.'],
  },
  doubleout: { pbp: ['BOTH of them are out! The referee has nothing for it: a double ring-out, and a draw!'], col: ['I have seen it twice in forty years. Three times now.'] },
  suplex: {
    pbp: ['SUPLEX! {A} folds {B} over backwards!', '{A} bridges and sends {B} over the top! A suplex in the basin!', 'Over the shoulder and into the sand goes {B}!'],
    col: ['Back of the head. Back of the whole head.', 'I have seen that move end careers and at least one marriage.'],
  },
  launch: {
    pbp: ['{A} LAUNCHES {B} toward the surface!', 'Up, up, UP goes {B}!', '{B} has been sent into orbit by {A}!'],
    col: ['Somebody tell the seagulls.', 'That one will need a parachute, and they do not make them that small.'],
  },
  giantswing: {
    pbp: ['A GIANT SWING from {A}! {B} is going round and round and round...', '{A} is spinning {B} like a weathervane in a gale!'],
    col: ['I am dizzy and I am in the booth.'],
  },
  linethrow: { pbp: ['{A} slings {B} straight at the line!', '{A} is throwing for the line!'], col: ['Return to sender.', 'And do not come back.'] },
  combo: {
    // (the author, 7 Dec 2026: combos as "two piece" and so on, if they mention combos at all)
    pbp: ['{A} is putting it together! A {P} piece!', 'A {P} piece from {A}!', '{A} will not let {B} breathe! That is a {P} piece!'],
    col: ['Momentum. Once you have it, it has you.', 'You cannot block what you cannot see coming, Percival.'],
  },
  scrap: {
    pbp: ['They are tangled up! {A} and {B} are rolling in the sand!', 'SCRAP! It is all claws and legs in there!', '{A} jumps on {B} and here we go, a proper tear-up!', 'I cannot tell whose claw is whose! What a scrap!'],
    col: ['This is not boxing, Percival. This is two cats in a sack.', 'Somebody fetch a bucket. Oh. We are in the bucket.', 'Pure bar-room. I love it.'],
  },
  scrapend: {
    pbp: ['{A} comes out on top and flings {B} clean out of it!', 'Out of the cloud comes {B}, upside down and flying!', '{A} kicks {B} loose! Off it goes!'],
    col: ['Whoever wins the scrap wins the room.', 'You could hear the shell from the back of the bar.'],
  },
  scraphit: { pbp: ['Claws everywhere!', 'Biff! Bash! Something has come off!', 'They are still going at it!'] },
  juggle: { pbp: ['{A} catches {B} in the air!', 'Hit on the way down! {A} juggles {B}!', '{B} has not touched the sand and {A} is still swinging!'] },
  scramble: { pbp: ['{A} is over the line and scrambling back! Get back in!', '{A} is out... and swimming like mad to get back in!', 'Scramble from {A}! The count of the line is on!'], col: ['Swim, you beautiful idiot, swim!'] },
  leapfrog: { pbp: ['{A} goes over the top of {B} and out of the corner!', 'Up and over from {A}! Out of trouble at the line!'], col: ['That is how you leave a corner. Through the ceiling.'] },
  time60: { pbp: ['One minute remaining in this bout.'], col: ['Whoever is behind needs to find something now.'] },
  time10: { pbp: ['Ten seconds!'] },
  ko: {
    pbp: ['IT IS OVER! {B} is out cold and {A} wins by knockout!', '{B} is floating belly-up and the referee has seen enough! {A} wins!', 'That is it! {A}! By knockout!'],
    col: ['Somebody fetch the net.', 'Back to the bucket for {B}. Long way down.'],
  },
  dump: {
    pbp: ['Oh no. Oh, {B} has let go of everything.', 'And {B} is out cold and, I am sorry to report, unloading.', '{B} has soiled the basin! Somebody fetch the net. And a second net!'],
    col: ['That is the lunch going out the back door, Percival.', 'Twenty years in this game and that never gets less disgusting.', 'Nobody is drinking from that tank tonight.', 'The handler will be scrubbing that gravel till Tuesday.'],
  },
  tko: { pbp: ['That is the third knockdown and that is the fight. {A} by technical knockout!'], col: ['Three times on the sand. The rules are the rules.'] },
  decision: { pbp: ['That is the bell! We go to the judges\' cards...'] },
  decisionWin: { pbp: ['...and your winner, by {METHOD}: {A}!'], col: ['The judges got that right, for once.', 'I had it closer than that. But I always do.'] },
  draw: { pbp: ['...and the judges cannot separate them. A draw!'], col: ['Nobody goes in the pot tonight.'] },
  // Moves v1 (SHRIMP_MOVES.md): only bouts with the new moves ever raise these events.
  hammerspin: { pbp: ['{A} has {B} by the TAIL! Round it goes!', 'By the tail! {A} is winding up the Hammer Throw!', '{A} grabs the tail end and starts to spin. Oh, this is going to be a long way.'], col: ['Hold the tail, trust the hips. My uncle threw a bishop like that.'] },
  hammer: { pbp: ['AND AWAY GOES {B}! The Hammer Throw from {A}!', '{A} lets go and {B} is sailing over the whole basin!', 'What a release from {A}! {B} is still going!'], col: ['That one needs a stamp and a postcode.', 'Somebody measure that. Somebody please measure that.', 'I have seen shorter ferry crossings.'] },
  susanspin: { pbp: ['{A} is not stopping! Round and round and round...', 'The Lazy Susan! {A} just keeps on turning!', 'Still spinning! {A} has {B} going round like a dinner tray!'], col: ['I am going to be sick, and I am only watching.', 'This is how my mother served the Christmas sprouts.'] },
  susan: { pbp: ['{A} finally lets go and {B} goes off like a spinning top!', 'Out of the Lazy Susan flies {B}!'], col: ['They will both be seeing double till Thursday.'] },
  susanfall: { pbp: ['And {A} has fallen over! Too dizzy to stand!', '{A} lets go... and topples over! The room is still spinning!'], col: ['Serves it right. That is what you get for showing off.', 'The thrower always pays for that one.'] },
  powerbomb: { pbp: ['{A} lifts {B} right up overhead...', '{A} has {B} up over the head! Powerbomb coming!', 'Up goes {B}, held high by {A}!'] },
  pbhang: { pbp: ['...and holds it there...', 'Hanging there... hanging there...'] },
  powerbombhit: { pbp: ['POWERBOMB! {A} drives {B} into the sand!', 'DOWN IT COMES! A powerbomb from {A}!', 'Into the seabed! {A} powerbombs {B}!'], col: ['That one went through the gravel and out the other side.', 'You could see the sand jump from the back row.', 'There is a {SB}-shaped hole in the floor now, Percival.'] },
  chainstart: { pbp: ['{A} hooks {B} for the suplex...'] },
  chain2: { pbp: ['AND ANOTHER! {A} rolls straight into a second suplex!', 'Again! {A} is not letting go!', 'A second one! The suplex chain from {A}!'], col: ['Rolling suplexes. In the basin. I need a sit down.'] },
  chain3: { pbp: ['THREE! THREE SUPLEXES! {A} has done the full chain!', 'And a THIRD! {A} completes the chain! Unbelievable!', 'The full set! Three suplexes from {A}!'], col: ['You may never see that again. I may never see anything again.', 'That is a once-in-a-season thing, Percival.', 'Three. On the bounce. I am writing to the Commission.'] },
  chainbreak: { pbp: ['{A} breaks out of the chain!', 'Not this time! {A} wriggles out before the next one!', '{A} has had enough of that and breaks free!'], col: ['Smart. You do not stay for the third.', 'The second one is where you leave.'] },
  chainflip: { pbp: ['{A} tail-flips right out of the suplex chain!'] },
  bowlspin: { pbp: ['{A} has {B} curled up like a ball...', '{B} is rolled up tight in the claws of {A}...'] },
  bowl: { pbp: ['{A} BOWLS {B} down the lane!', 'The Bowling Ball! {B} is rolling along the sand!', 'Underarm from {A} and {B} goes bouncing away!'], col: ['Strike!', 'Mind the gutter.', 'That is a shrimp, not a skittle. Nobody told {A}.'] },
  breach: { pbp: ['OUT OF THE WATER! {B} has left the basin altogether!', '{B} BREACHES! Up into the open air!', '{B} is out of the water and still going up!'], col: ['I have not seen one of those leave the water since the Hocking Final.', 'Look out above!', 'That is no longer boxing, that is aviation.'] },
  splashdown: { pbp: ['And {A} comes back down with a SPLASH!', 'Splashdown! {A} is back in the water!', 'Down comes {A}! The front row is soaked!'], col: ['The front row paid extra for that.', 'Nobody in the first two rows is dry now.'] },
  juggle2: { pbp: ['{A} keeps {B} up there!', 'Another one in the air from {A}!', '{B} has not come down yet!'] },
  juggle3: { pbp: ['STILL UP THERE! {A} will not let {B} land!', 'And again! {B} is being kept in the air like a balloon at a fete!', '{A} is JUGGLING {B}!'], col: ['Somebody stop this. No, do not stop this.', 'I have seen seals do less with a ball.'] },
  juggle4: { pbp: ['THIS IS ABSURD! {B} HAS NOT TOUCHED THE SAND IN AGES!', 'I HAVE NEVER SEEN ANYTHING LIKE IT! {A} IS STILL GOING!', 'UP! AND UP! AND UP AGAIN! {A}!'], col: ['I am standing. I am on my chair. I am seventy-three.', 'Write it down. Somebody write all of this down.', 'They will name a pub after this.'] },
  spikewind: { pbp: ['{A} is up above {B}...', '{A} gets over the top of {B}...'] },
  spike: { pbp: ['SPIKED! {A} drives {B} straight down into the sand!', 'THE SEABED SPIKE from {A}!', 'Down from the heavens! {A} spikes {B} into the seabed!'], col: ['Straight down. No forwarding address.', 'That is a volleyball move, Percival. In a fish fight.', 'You could plant potatoes in that hole.'] },
  cannon: { pbp: ['{A} is heading for the surface... {A} is OUT of the water!', 'The CANNONBALL! {A} leaps clean out of the basin!', 'Up goes {A}, out of the water and into the sky!'], col: ['Here it comes. Brace, {B}.', 'Every shrimp dreams of that one.'] },
  cannondive: { pbp: ['And down {A} comes, straight at {B}!', 'Back in the water and diving at {B}!'] },
  cannonhit: { pbp: ['DIRECT HIT! The cannonball lands right on {B}!', 'BOOM! {A} comes down on {B} like a sack of anchors!', 'Bullseye! The cannonball from {A}!'], col: ['From that height, even a shrimp hurts.', 'They should charge for those seats.'] },
  glassflop: { pbp: ['SPLAT! {B} hits the glass out of the water and slides down it like a wet kipper!', '{B} smacks into the glass up in the open air... and flops!', 'Off the glass! {B} peels off it and drops back in!'], col: ['Like a bird into a conservatory window.', 'That will leave a mark on the glass. And on {B}.', 'Somebody wipe that pane.'] },
  feint: { pbp: ['{A} shows the big one... and {B} bites!', 'Dummy! {A} sold that one and {B} bought it!', 'The feint from {A}! {B} went for it hook, line and sinker!'], col: ['Oldest trick in the bucket.', 'You have to sell it with the eyes, Percival. All eight of them.'] },
  feintmiss: { pbp: ['{A} fakes it, and comes in anyway.'] },
  feintread: { pbp: ['{A} is not buying the feint from {B}.', 'Nothing doing. {A} saw that one coming a mile off.', '{B} shows it, and {A} just watches.'], col: ['Patience. You cannot feint a fighter who is not in a hurry.'] },
  clawcatch: { pbp: ['CAUGHT IT! {A} catches the {M} in the claw!', 'The claw-catch from {A}! {B} is wide open!', '{A} plucks that {M} right out of the water!'], col: ['That is a lobster move. Whatever it is, that is a lobster move.', 'Timing. You either have it or you eat it.', 'Like catching a cricket ball with a pair of pliers.'] },
  catchmiss: { pbp: ['{A} goes for the catch and gets it all wrong! Eats the lot!', 'Too {EARLY}! {A} reaches for it and takes it flush!', 'The catch is on... and missed! {A} wears it!'], col: ['That is the risk. That is always the risk.', 'Greedy.'] },
  cutter: { pbp: ['Snip, snip, snip from {A}!', '{A} goes to the small claw. Little cuts.', 'The cutters from {A}! Death by a thousand snips!'], col: ['Like being nibbled by a stapler.', 'Those add up, Percival. They add up.'] },
  swept: { pbp: ['SWEPT! {A} takes the legs right out from under {B}!', 'The tail-whip from {A}! {B} goes head over tail!', '{A} sweeps {B} clean off the sand!'], col: ['You cannot block what comes in at the ankles.', 'Ten legs and not one of them under it.'] },
  sweptguard: { pbp: ['Under the guard! {A} sweeps {B} off the sand!'] },
  swarm: { pbp: ['{A} SWARMS ALL OVER {B}!', 'Here comes the swarm! {A} is everywhere at once!', '{A} pours it on! Tiny jabs from every angle!'], col: ['It is like being mobbed by a tin of anchovies.', 'Finish it. Go on, finish it!'] },
  // Moves v1, the dirty moves and the ref. The booth calls it whether the ref saw it or not.
  dpoke: { pbp: ['Oh, that is filthy! {A} has gone for the eyestalk!', 'A claw in the eye from {A}! {B} cannot see a thing!', 'Right in the eyestalk! {A} has poked {B} in the eye!'], col: ['Eyes on stalks, Percival, they are right there for the taking. Still. Disgusting.', 'That stalk will be pointing the wrong way for a week.'] },
  dyank: { pbp: ['{A} has {B} by the antenna and is hauling it toward the line!', 'An antenna yank from {A}! {B} is dragged off balance!', 'By the feelers! {A} yanks {B} by the antenna!'], col: ['You do not grab a fellow by the whiskers. You just do not.', 'Pulled by the feelers like a dog on a lead.'] },
  dleg: { pbp: ['{A} has pulled a leg! {B} goes over!', 'Down at the legs! {A} trips {B} with a sly little tug!', '{A} grabs a leg and {B} topples!'], col: ['Ten legs, and that one was not even holding anything up.', 'Schoolyard stuff. Effective schoolyard stuff.'] },
  dlate: { pbp: ['LATE! {A} hits {B} well after it should have stopped!', 'A cheap shot from {A}, and {B} was barely up!', 'Oh, that was LATE from {A}!'], col: ['The break was called. Everybody heard it. Everybody but {A}.', 'You do not hit a fighter getting up. There is a code. Somewhere.'] },
  dholdon: { pbp: ['The ref has called the break and {A} is still squeezing!', '{A} will not let go! The ref wants them apart and {A} hangs on!', 'Break means break, {A}! Still hanging on!'], col: ['Holding on like a limpet with a grudge.', 'Deaf. Suddenly, conveniently deaf.'] },
  refmissed: { pbp: ['And the ref missed it!', 'The ref did not see that. Somehow.', 'Nothing from the ref. Nothing!'], col: ['The whole tank saw it. The crowd saw it. My aunt saw it and she is at home.', 'Stripes, Percival. All those stripes and not one eye between them.', 'The fish was looking at the sand. Of course it was.'] },
  refwarn: { pbp: ['The ref is in! A warning for {A}!', 'The striped fish swims in and wags a fin at {A}. That is a warning.', 'A warning for {A}. One more and it costs.'], col: ['A finger wagged. Or a fin. Close enough.', 'That is the friendly one. There will not be another friendly one.'] },
  refdeduct: { pbp: ['That is a point off! The ref takes a point from {A}!', 'The ref has seen enough. A point deducted from {A}!', 'Point deduction! {A} will pay for that on the cards!'], col: ['That could decide it, Percival. That could decide everything.', 'Cheating is only clever if it pays. That one did not.'] },
  refdeductB: { pbp: ['Straight to a deduction! That was too blatant for a warning! {A} loses a point!'], col: ['No warning for that. No warning deserved.'] },
  refdq: { pbp: ['THAT IS IT! {A} IS DISQUALIFIED! The ref has thrown {A} out!', 'DISQUALIFIED! The ref waves it off! {A} is out and {B} wins it!', 'It is over! {A} has been disqualified!'], col: ['Warned, docked, and now gone. Nobody can say there was no warning.', 'You can only push the stripes so far.', 'A shameful way to lose. A thrilling way to watch.'] },
  dqwin: { pbp: ['{A} wins by disqualification.'], col: ['Not how anyone wants to win. But a win is a win.'] },
  upset: { pbp: ['THE SHRIMP HAS THROWN THE LOBSTER! {A} has thrown {B}! That is the upset of the night!', 'I do not believe it! {A}, the shrimp, has thrown {B}, the lobster!', 'A SHRIMP THROWING A LOBSTER! You will never see that again! {A}!'], col: ['Somebody fetch my pills.', 'That is the upset of the night. Of the year, probably.', 'Four and a half times its own weight. I am going to need a minute, Percival.'] },
  ambient: [
    'For those just joining us, this is sanctioned basin boxing, under the Hocking rules.',
    'The referee tonight is in the good waders.',
    'A reminder that the use of bait in the corner is strictly prohibited.',
    'The water temperature is a brisk eleven degrees, which the purists insist on.',
    'Every claw in this basin has been inspected by the Commission. Twice.',
  ],
  ambientCol: [
    'You learn more about a crustacean in four minutes in the basin than in a year in the bucket.',
    'My late husband always said: watch the antennae, not the claws.',
    'In my day we fought them in the bath, and we were grateful.',
    'The thing about the {SA} is it believes every fight is its last. Usually it is right.',
  ],
};

const PARTS = ['carapace', 'tail', 'third leg', 'tail fan', 'shell', 'antenna'];

export class Commentary {
  // venue: where the booth says it is (the viewer's occasion, a game addition); the prototype's own cellar without one.
  constructor(S, venue = 'the cellar of the Plough and Net') {
    this.venue = venue;
    this.rng = new RNG(hash32('commentary', S.seed));
    this.lastT = -99;
    this.lastLowT = -99;
    this.lastEncT = [-99, -99];
    this.lastAmbient = 0;
    this.used = new Map();
    this.out = [];
  }

  ctx(S, a, b) {
    const fa = a >= 0 ? S.fighters[a] : null, fb = b >= 0 ? S.fighters[b] : null;
    return {
      A: fa ? fa.name : '', B: fb ? fb.name : '',
      SA: fa ? fa.sp.label.toLowerCase() : '', SB: fb ? fb.sp.label.toLowerCase() : '',
      // the plural (the ticket session, UX-027: "Two crayfish", not "crayfishs"): shrimp and crayfish as they are, lobsters
      SAS: fa ? ((l) => (/(shrimp|fish)$/.test(l) ? l : `${l}s`))(fa.sp.label.toLowerCase()) : '',
      OA: fa ? fa.def.origin : '', OB: fb ? fb.def.origin : '',
      VENUE: this.venue,
      PART: this.rng.pick(PARTS),
    };
  }

  fill(tpl, c) {
    return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in c ? c[k] : m));
  }

  // Least recently used line in the list; ties broken at random.
  pickLine(list) {
    this.n = (this.n || 0) + 1;
    let best = Infinity, cands = [];
    for (const l of list) {
      const u = this.used.get(l) ?? -1;
      if (u < best) { best = u; cands = [l]; } else if (u === best) cands.push(l);
    }
    const l = this.rng.pick(cands);
    this.used.set(l, this.n);
    return l;
  }

  say(S, voice, list, c, prio) {
    if (!list || !list.length) return;
    this.out.push({ t: S.t, voice, text: this.fill(this.pickLine(list), c), prio });
    this.lastT = S.t;
    if (prio < 2) this.lastLowT = S.t;
  }

  // Minor events only get a line when it has been quiet for a bit.
  minorOk(S, gap = 2.4) { return S.t - this.lastLowT > gap && S.t - this.lastT > 1.2; }

  process(S) {
    this.out = [];
    const L = LINES;
    for (const e of S.events) {
      const c = this.ctx(S, e.a ?? -1, e.b ?? -1);
      c.M = e.move ? this.rng.pick(MOVE_NAMES[e.move] || [e.move]) : '';
      switch (e.type) {
        case 'bell': {
          const [A, B] = S.fighters;
          const c2 = this.ctx(S, 0, 1);
          this.say(S, 'pbp', L.bell.pbp, c2, 3);
          this.say(S, 'col', L.bell.col, c2, 1);
          const sa = A.species, sb = B.species;
          let mu = null;
          if (sa === sb) mu = L.matchup.same;
          else if ((sa === 'shrimp' && sb === 'lobster') || (sb === 'shrimp' && sa === 'lobster')) { mu = L.matchup.shrimpVlobster; c2.S = sa === 'shrimp' ? A.name : B.name; c2.L = 'lobster'; }
          else if ((sa === 'crayfish' && sb === 'lobster') || (sb === 'crayfish' && sa === 'lobster')) mu = L.matchup.crayVlobster;
          else mu = L.matchup.shrimpVcray;
          this.say(S, 'col', mu, c2, 1);
          break;
        }
        case 'hit':
          if (e.scrap) { if (e.big && this.minorOk(S, 2.5)) this.say(S, 'pbp', L.scraphit.pbp, c, 0); break; }
          if (e.juggle && S.mv) { /* moves v1: the airjuggle event calls it, louder each time */ }
          else if (e.move === 'spike' || e.move === 'swarm') { /* called by their own events */ }
          else if (e.move === 'cutter') { if (this.minorOk(S, 2)) { this.say(S, 'pbp', L.cutter.pbp, c, 1); if (this.rng.chance(0.25)) this.say(S, 'col', L.cutter.col, c, 1); } }
          else if (e.juggle && e.dmg > 4) this.say(S, 'pbp', L.juggle.pbp, c, 2);
          else if (e.move === 'snap') { this.say(S, 'pbp', L.snaphit.pbp, c, 2); if (this.rng.chance(0.4)) this.say(S, 'col', L.snaphit.col, c, 1); }
          else if (e.counter && (e.dmg > 7 || (e.dmg > 3 && this.minorOk(S, 2)))) this.say(S, 'pbp', L.counter.pbp, c, e.dmg > 7 ? 2 : 1);
          else if (e.big) { this.say(S, 'pbp', L.big.pbp, c, 2); if (this.rng.chance(0.35)) this.say(S, 'col', L.big.col, c, 1); }
          else if (this.minorOk(S)) this.say(S, 'pbp', L.jab.pbp, c, 0);
          break;
        case 'block': if (this.minorOk(S, 3.5)) this.say(S, 'pbp', L.block.pbp, c, 0); break;
        case 'guardbreak': this.say(S, 'pbp', L.guardbreak.pbp, c, 2); break;
        case 'whiff':
          if (e.move === 'snap') { if (this.minorOk(S)) this.say(S, 'pbp', L.snapmiss.pbp, c, 0); }
          else if (e.move !== 'jab' && this.minorOk(S, 2)) { this.say(S, 'pbp', L.whiff.pbp, c, 1); if (this.rng.chance(0.25)) this.say(S, 'col', L.whiff.col, c, 1); }
          break;
        case 'grab': this.say(S, 'pbp', L.grab.pbp, c, 2); break;
        case 'grabmiss': if (this.minorOk(S)) this.say(S, 'pbp', L.grabmiss.pbp, c, 0); break;
        case 'escape': this.say(S, 'pbp', L.escape.pbp, c, 2); if (this.rng.chance(0.3)) this.say(S, 'col', L.escape.col, c, 1); break;
        case 'tailflip':
          if (e.escaping) { this.say(S, 'pbp', L.flipescape.pbp, c, 2); if (this.rng.chance(0.5)) this.say(S, 'col', L.flipescape.col, c, 1); }
          else if (this.minorOk(S, 4)) this.say(S, 'pbp', L.tailflip.pbp, c, 0);
          break;
        case 'squeeze': this.say(S, 'pbp', L.squeeze.pbp, c, 1); if (this.rng.chance(0.3)) this.say(S, 'col', L.squeeze.col, c, 1); break;
        case 'throwspin':
          if (e.kind === 'hammer') { this.say(S, 'pbp', L.hammerspin.pbp, c, 2); if (this.rng.chance(0.3)) this.say(S, 'col', L.hammerspin.col, c, 1); }
          else if (e.kind === 'susan') { this.say(S, 'pbp', L.susanspin.pbp, c, 2); if (this.rng.chance(0.4)) this.say(S, 'col', L.susanspin.col, c, 1); }
          else if (e.kind === 'bowl') this.say(S, 'pbp', L.bowlspin.pbp, c, 1);
          else if (e.chain === 1) this.say(S, 'pbp', L.chainstart.pbp, c, 1);
          else if (e.chain === 2) { this.say(S, 'pbp', L.chain2.pbp, c, 2); if (this.rng.chance(0.3)) this.say(S, 'col', L.chain2.col, c, 1); }
          else if (e.chain >= 3) this.say(S, 'pbp', L.chain3.pbp, c, 3);
          else if (this.minorOk(S, 1)) this.say(S, 'pbp', L.throwspin.pbp, c, 1);
          break;
        case 'susanfall': this.say(S, 'pbp', L.susanfall.pbp, c, 2); if (this.rng.chance(0.5)) this.say(S, 'col', L.susanfall.col, c, 1); break;
        case 'powerbomb': this.say(S, 'pbp', L.powerbomb.pbp, c, 2); break;
        case 'pbhang': this.say(S, 'pbp', L.pbhang.pbp, c, 2); break;
        case 'powerbombhit': this.say(S, 'pbp', L.powerbombhit.pbp, c, 3); if (this.rng.chance(0.6)) this.say(S, 'col', L.powerbombhit.col, c, 1); break;
        case 'suplexlink': if (e.n === 1) this.say(S, 'pbp', L.suplex.pbp, c, 2); break;
        case 'chainbreak':
          this.say(S, 'pbp', e.flip ? L.chainflip.pbp : L.chainbreak.pbp, c, 2);
          if (this.rng.chance(0.35)) this.say(S, 'col', L.chainbreak.col, c, 1);
          break;
        case 'feint': if (e.baited) { this.say(S, 'pbp', L.feint.pbp, c, 2); if (this.rng.chance(0.3)) this.say(S, 'col', L.feint.col, c, 1); } else if (this.minorOk(S, 3)) this.say(S, 'pbp', L.feintmiss.pbp, c, 0); break;
        case 'feintread': if (this.minorOk(S, 2)) { this.say(S, 'pbp', L.feintread.pbp, c, 1); if (this.rng.chance(0.3)) this.say(S, 'col', L.feintread.col, c, 1); } break;
        case 'clawcatch': this.say(S, 'pbp', L.clawcatch.pbp, c, 3); if (this.rng.chance(0.5)) this.say(S, 'col', L.clawcatch.col, c, 1); break;
        case 'catchmiss': c.EARLY = e.early ? 'early' : 'late'; this.say(S, 'pbp', L.catchmiss.pbp, c, 2); if (this.rng.chance(0.4)) this.say(S, 'col', L.catchmiss.col, c, 1); break;
        case 'swept': this.say(S, 'pbp', e.guarded ? L.sweptguard.pbp : L.swept.pbp, c, 2); if (this.rng.chance(0.35)) this.say(S, 'col', L.swept.col, c, 1); break;
        case 'dirty': {
          const k = { poke: 'dpoke', yank: 'dyank', leg: 'dleg', late: 'dlate', holdon: 'dholdon' }[e.kind];
          this.say(S, 'pbp', L[k].pbp, c, 2);
          if (!e.seen) this.say(S, this.rng.chance(0.5) ? 'pbp' : 'col', this.rng.chance(0.5) ? L.refmissed.pbp : L.refmissed.col, c, 2);
          else if (this.rng.chance(0.35)) this.say(S, 'col', L[k].col, c, 1);
          break;
        }
        case 'refwarn': this.say(S, 'pbp', L.refwarn.pbp, c, 2); if (this.rng.chance(0.4)) this.say(S, 'col', L.refwarn.col, c, 1); break;
        case 'refdeduct': this.say(S, 'pbp', e.blatant && e.n === 2 && S.ref.warned[e.a] === 0 ? L.refdeductB.pbp : L.refdeduct.pbp, c, 3); this.say(S, 'col', L.refdeduct.col, c, 1); break;
        case 'refdq': this.say(S, 'pbp', L.refdq.pbp, c, 3); this.say(S, 'col', L.refdq.col, c, 2); break;
        case 'swarm': this.say(S, 'pbp', L.swarm.pbp, c, 3); if (this.rng.chance(0.4)) this.say(S, 'col', L.swarm.col, c, 1); break;
        case 'glassflop': this.say(S, 'pbp', L.glassflop.pbp, c, 2); if (this.rng.chance(0.5)) this.say(S, 'col', L.glassflop.col, c, 1); break;
        case 'airjuggle': {
          const T2 = e.n >= 4 ? L.juggle4 : e.n === 3 ? L.juggle3 : L.juggle2;
          this.say(S, 'pbp', T2.pbp, c, e.n >= 3 ? 3 : 2);
          if (T2.col && this.rng.chance(e.n >= 4 ? 0.8 : 0.3)) this.say(S, 'col', T2.col, c, 2);
          break;
        }
        case 'windup': if (e.move === 'spike' && this.minorOk(S, 1)) this.say(S, 'pbp', L.spikewind.pbp, c, 1); break;
        case 'spike': this.say(S, 'pbp', L.spike.pbp, c, 3); if (this.rng.chance(0.5)) this.say(S, 'col', L.spike.col, c, 1); break;
        case 'cannon': this.say(S, 'pbp', L.cannon.pbp, c, 3); if (this.rng.chance(0.4)) this.say(S, 'col', L.cannon.col, c, 1); break;
        case 'cannonhit': this.say(S, 'pbp', L.cannonhit.pbp, c, 3); if (this.rng.chance(0.4)) this.say(S, 'col', L.cannonhit.col, c, 1); break;
        case 'breach': if (e.own) break; this.say(S, 'pbp', L.breach.pbp, c, 3); if (this.rng.chance(0.6)) this.say(S, 'col', L.breach.col, c, 1); break;
        case 'splashdown': if (e.own) { const c3 = this.ctx(S, e.a, 1 - e.a); this.say(S, 'pbp', L.cannondive.pbp, c3, 2); break; } this.say(S, 'pbp', L.splashdown.pbp, c, 2); if (this.rng.chance(0.4)) this.say(S, 'col', L.splashdown.col, c, 1); break;
        case 'throw': {
          if (e.slam) { this.say(S, 'pbp', L.throw.pbp, c, 2); break; }
          if (e.upset) { this.say(S, 'pbp', L.upset.pbp, c, 3); this.say(S, 'col', L.upset.col, c, 2); break; }
          if (e.kind === 'hammer' || e.kind === 'susan' || e.kind === 'bowl') {
            const T2 = L[e.kind];
            this.say(S, 'pbp', T2.pbp, c, 2);
            if (this.rng.chance(0.45)) this.say(S, 'col', T2.col, c, 1);
            break;
          }
          if (e.kind === 'breach' || e.chain > 1) break; // the breach and the chain are called as they happen
          const T = e.kind === 'suplex' ? L.suplex : e.kind === 'launch' ? L.launch : e.turns >= 2 ? L.giantswing : e.forLine ? L.linethrow : L.throw;
          this.say(S, 'pbp', T.pbp, c, 2);
          if (T.col && this.rng.chance(0.35)) this.say(S, 'col', T.col, c, 1);
          break;
        }
        case 'scrap': this.say(S, 'pbp', L.scrap.pbp, c, 2); if (this.rng.chance(0.35)) this.say(S, 'col', L.scrap.col, c, 1); break;
        case 'scrapend': this.say(S, 'pbp', L.scrapend.pbp, c, 2); if (this.rng.chance(0.2)) this.say(S, 'col', L.scrapend.col, c, 1); break;
        case 'combo':
          if (e.n >= 3 && this.minorOk(S, 1.5)) { c.N = e.n; c.P = PIECES[e.n] || String(e.n); this.say(S, 'pbp', L.combo.pbp, c, 2); if (e.n >= 4 && this.rng.chance(0.4)) this.say(S, 'col', L.combo.col, c, 1); }
          break;
        case 'slamrise': this.say(S, 'pbp', L.slamrise.pbp, c, 2); break;
        case 'slam': this.say(S, 'pbp', L.slam.pbp, c, 3); if (this.rng.chance(0.6)) this.say(S, 'col', L.slam.col, c, 1); break;
        case 'wallhit':
          if (e.selfInflicted) { this.say(S, 'pbp', L.selfwall.pbp, c, 2); if (this.rng.chance(0.5)) this.say(S, 'col', L.selfwall.col, c, 1); }
          else if (e.dmg > 2) {
            this.say(S, 'pbp', e.surface === 'floor' ? L.floorhit.pbp : L.wallhit.pbp, c, 2);
            if (e.dmg > 8 && this.rng.chance(0.4)) this.say(S, 'col', L.wallhit.col, c, 1);
          }
          break;
        case 'ram':
          if (e.dmg > 6 || (e.dmg > 2 && this.minorOk(S, 3))) this.say(S, 'pbp', e.rammed ? L.ram.pbp : L.bowl.pbp, c, e.dmg > 6 ? 2 : 0);
          break;
        case 'stunned': {
          const c2 = this.ctx(S, e.a, -1);
          this.say(S, 'pbp', L.stunned.pbp, c2, 2);
          if (this.rng.chance(0.4)) this.say(S, 'col', L.stunned.col, c2, 1);
          break;
        }
        case 'knockdown': this.say(S, 'pbp', L.knockdown.pbp, c, 3); if (this.rng.chance(0.5)) this.say(S, 'col', L.knockdown.col, c, 1); break;
        case 'count': {
          const words = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'TEN'];
          c.N = words[e.n] || String(e.n);
          this.say(S, 'pbp', L.count.pbp, c, 3);
          break;
        }
        case 'getup': {
          const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
          c.N = words[e.n] || String(e.n);
          this.say(S, 'pbp', L.getup.pbp, c, 3);
          if (this.rng.chance(0.5)) this.say(S, 'col', L.getup.col, c, 1);
          break;
        }
        case 'fight': if (this.rng.chance(0.5)) this.say(S, 'pbp', L.fight.pbp, c, 1); break;
        case 'gassed': this.say(S, 'pbp', L.gassed.pbp, c, 1); if (this.rng.chance(0.5)) this.say(S, 'col', L.gassed.col, c, 1); break;
        case 'display': if (this.minorOk(S, 4)) { this.say(S, 'pbp', L.display.pbp, c, 0); if (this.rng.chance(0.5)) this.say(S, 'col', L.display.col, c, 0); } break;
        case 'armor': if (this.minorOk(S, 3)) { this.say(S, 'pbp', L.armor.pbp, c, 1); if (this.rng.chance(0.4)) this.say(S, 'col', L.armor.col, c, 1); } break;
        case 'encourage':
          if (S.t - this.lastEncT[e.a] > 5) {
            this.lastEncT[e.a] = S.t;
            c.C = e.a === 0 ? 'east' : 'west'; // the corners are east and west (the author, 10 Dec 2026)
            this.say(S, 'pbp', L.encourage[e.key], c, 1);
          }
          break;
        case 'ringout':
          if (e.both) { this.say(S, 'pbp', L.doubleout.pbp, c, 3); this.say(S, 'col', L.doubleout.col, c, 1); }
          else if (e.self) { this.say(S, 'pbp', L.selfout.pbp, c, 3); this.say(S, 'col', L.selfout.col, c, 1); }
          else { this.say(S, 'pbp', L.ringout.pbp, c, 3); if (this.rng.chance(0.7)) this.say(S, 'col', L.ringout.col, c, 1); }
          break;
        case 'scramble': if (this.minorOk(S, 1)) { this.say(S, 'pbp', L.scramble.pbp, c, 2); if (this.rng.chance(0.25)) this.say(S, 'col', L.scramble.col, c, 1); } break;
        case 'leapfrog': if (this.minorOk(S, 2)) { this.say(S, 'pbp', L.leapfrog.pbp, c, 1); if (this.rng.chance(0.3)) this.say(S, 'col', L.leapfrog.col, c, 1); } break;
        case 'time':
          if (e.left === 60) { this.say(S, 'pbp', L.time60.pbp, c, 2); this.say(S, 'col', L.time60.col, c, 1); }
          else this.say(S, 'pbp', L.time10.pbp, c, 2);
          break;
        case 'end': {
          const r = S.result;
          const c2 = this.ctx(S, r.winner, r.winner >= 0 ? 1 - r.winner : -1);
          c2.METHOD = r.method.toLowerCase();
          if (r.method === 'KO') { this.say(S, 'pbp', L.ko.pbp, c2, 3); this.say(S, 'col', L.ko.col, c2, 1); }
          else if (r.method.includes('ing-out')) { /* the ringout event has said it */ }
          else if (r.method === 'DQ') { this.say(S, 'pbp', L.dqwin.pbp, c2, 2); if (this.rng.chance(0.5)) this.say(S, 'col', L.dqwin.col, c2, 1); }
          else if (r.method === 'TKO') { this.say(S, 'pbp', L.tko.pbp, c2, 3); this.say(S, 'col', L.tko.col, c2, 1); }
          else {
            this.say(S, 'pbp', L.decision.pbp, c2, 3);
            if (r.winner >= 0) { this.say(S, 'pbp', L.decisionWin.pbp, c2, 3); this.say(S, 'col', L.decisionWin.col, c2, 1); }
            else { this.say(S, 'pbp', L.draw.pbp, c2, 3); this.say(S, 'col', L.draw.col, c2, 1); }
          }
          if ((r.method === 'KO' || r.method === 'TKO') && (S.P.fx.poop ?? 1) > 0) { this.say(S, 'pbp', L.dump.pbp, c2, 2); this.say(S, 'col', L.dump.col, c2, 1); }
          break;
        }
      }
    }
    // Colour in the lulls.
    if (!S.over && S.t - this.lastT > 7 && S.t - this.lastAmbient > 9) {
      this.lastAmbient = S.t;
      const who = this.rng.int(0, 1);
      const f = S.fighters[who];
      const c = this.ctx(S, who, 1 - who);
      const r = this.rng.next();
      if (r < 0.4) this.say(S, 'col', REGION_LINES[f.def.origin] || L.ambientCol, c, 0);
      else if (r < 0.65) this.say(S, 'pbp', L.ambient, c, 0);
      else if (r < 0.85) this.say(S, 'col', L.ambientCol, c, 0);
      else {
        const [A, B] = S.fighters;
        const lead = A.stats.dmg > B.stats.dmg + 5 ? A : B.stats.dmg > A.stats.dmg + 5 ? B : null;
        this.out.push({ t: S.t, voice: 'col', text: lead ? `${lead.name} is ahead on my card, for what that is worth.` : 'I have it dead level. Nobody has taken this basin yet.', prio: 0 });
        this.lastT = S.t;
      }
    }
    return this.out;
  }
}
