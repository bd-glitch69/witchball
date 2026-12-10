// Fighter names. Every home town names its fighters in its own voice (the same
// register as its crowd in the booth), every species has its own stock (shrimp
// are small and rude, crayfish come up out of the ditch, lobsters are posh and
// expensive), and on top sits a Basin-wide stock of seafood, seaside, pub and
// household names. Shapes: a title and a word, a whole phrase, a plain first
// name on a shellfish surname (sometimes double-barrelled, sometimes with a
// "nickname" in the middle), "The" and a word, a name and its species, species
// puns, the odd Junior or Third. Epithets lean on what the fighter is actually
// like (its strongest trait), so a name tells you something about how it fights.
//
// Crude is welcome (bathroom humour everyone is in on); nothing aimed at a
// group, no slurs (puns on the famous are fine). Names come from their own random stream:
// changing them never touches a fighter's attributes.

import { RNG, hash32 } from './rng.js';

// ------------------------------------------------------------ the Basin-wide stock

const FN_TITLES = ['Uncle', 'Little', 'Big', 'Old', 'Sister', 'The Reverend', 'Captain', 'Lord', 'Mister', 'Lady',
  'Saint', 'Dirty', 'Gentleman', 'Mad', 'Sweet', 'Kid', 'Doctor', 'Aunt', 'Young', 'Brother', 'Professor', 'Mother',
  'Fat', 'Lucky', 'Sloppy', 'Deacon', 'Grandad', 'Smokin\'', 'Wet', 'Honest', 'Baby', 'Major', 'Judge', 'Nanna',
  'Auntie', 'Granny', 'Pops', 'Cousin', 'Squire', 'Bishop', 'Sergeant', 'Constable', 'Nurse', 'Coach', 'Chef',
  'Skipper', 'Bosun', 'Admiral', 'Commodore', 'Count', 'Duchess', 'Duke', 'Prince', 'Princess', 'Queenie', 'King',
  'Grumpy', 'Soggy', 'Smelly', 'Greasy', 'Crusty', 'Salty', 'Spicy', 'Tangy', 'Wobbly', 'Wonky', 'Rotten', 'Lazy',
  'Mighty', 'Handsome', 'Gorgeous', 'Gentle', 'Filthy', 'Dodgy', 'Shifty', 'Slippery', 'Steady', 'Cheeky', 'Nasty',
  'Nervous', 'Angry', 'Sleepy', 'Moody', 'Sticky', 'Clammy', 'Fishy', 'Stinky', 'Two-Ton', 'Ten-Pint', 'Mrs',
  'Father', 'Elder', 'Pastor', 'Vicar', 'Matron', 'Landlord', 'Bailiff', 'Foreman', 'Alderman', 'Mayor', 'Sheriff',
  'Lollipop', 'Dinner Lady', 'Kingpin', 'Boss', 'Chief', 'Fast', 'Slow', 'Damp', 'Moist', 'Rancid', 'Pungent',
  'Raw', 'Boiled', 'Battered', 'Pickled', 'Smoked', 'Potted', 'Devilled', 'Lightly Salted', 'Unwashed', 'Unhinged'];
const FN_WORDS = ['Brine', 'Pickle', 'Barnacle', 'Mudbottom', 'Gristle', 'Snapper', 'Bisque', 'Chowder', 'Clamshank',
  'Ironclaw', 'Soup', 'Thimble', 'Pockets', 'Knuckles', 'Tidewater', 'Bilge', 'Scampi', 'Gumbo', 'Grits',
  'Saltpeter', 'Whelk', 'Cockle', 'Dredge', 'Spratt', 'Gravy', 'Pumice', 'Rumpot', 'Sludge', 'Tallow', 'Butter',
  'Mussels', 'Crumpet', 'Ballast', 'Fathom', 'Sixpence', 'Pudding', 'Kipper', 'Haddock', 'Toffee', 'Stinker',
  'Winkle', 'Brisket', 'Scallop', 'Dumpling', 'Lard', 'Chutney', 'Plankton', 'Squelch', 'Nibbles', 'Gherkin',
  'Bloater', 'Seaweed', 'Bollard', 'Cutlet', 'Sprocket', 'Dripping', 'Trotter', 'Mackerel', 'Clagg', 'Scuttle',
  'Gubbins', 'Bunion', 'Cobbler', 'Nugget', 'Pilchard', 'Custard', 'Scrumpy', 'Moss', 'Sardine', 'Fishpaste',
  // the chippy, the caff and the biscuit tin
  'Bap', 'Barm', 'Teacake', 'Rissole', 'Saveloy', 'Porkpie', 'Battenberg', 'Bakewell', 'Eccles', 'Garibaldi',
  'Hobnob', 'Digestive', 'Bourbon', 'Crumble', 'Trifle', 'Blancmange', 'Jelly', 'Rollmop', 'Whitebait', 'Anchovy',
  'Herring', 'Pollock', 'Halibut', 'Turbot', 'Plaice', 'Gurnard', 'Monkfish', 'Bream', 'Tench', 'Eel', 'Cuttle',
  'Limpet', 'Periwinkle', 'Oyster', 'Razorclam', 'Quahog', 'Conch', 'Urchin', 'Starfish', 'Sponge', 'Anemone',
  'Lugworm', 'Ragworm', 'Sandhopper', 'Bladderwrack', 'Samphire', 'Dulse', 'Laverbread', 'Vinegar', 'Batter',
  'Scraps', 'Mushy', 'Ketchup', 'Mayonnaise', 'Piccalilli', 'Marmalade', 'Treacle', 'Suet', 'Pastry', 'Gravybone',
  'Fishcake', 'Scotch Egg', 'Pasty', 'Bloomer', 'Crusty', 'Tartare', 'Kedgeree', 'Bovril', 'Pickled Egg',
  // the seaside
  'Driftwood', 'Flotsam', 'Jetsam', 'Bilgewater', 'Sandbar', 'Shingle', 'Groyne', 'Breakwater', 'Jetty', 'Pier',
  'Slipway', 'Foghorn', 'Anchor', 'Rudder', 'Bowline', 'Hawser', 'Capstan', 'Bulkhead', 'Porthole', 'Galley',
  'Dinghy', 'Coracle', 'Trawler', 'Winch', 'Tarpaulin', 'Oilskin', 'Wellies', 'Deckchair', 'Windbreak', 'Pebble',
  'Seagull', 'Gannet', 'Cormorant', 'Puffin', 'Kittiwake', 'Shag', 'Sandcastle', 'Candyfloss', 'Rock Pool', 'Bucket',
  // the pub
  'Tankard', 'Snakebite', 'Shandy', 'Stout', 'Bitter', 'Porter', 'Cider', 'Perry', 'Scratchings', 'Dartboard',
  'Jukebox', 'Beermat', 'Dregs', 'Slops', 'Lock-In', 'Snug', 'Kitty', 'Pint', 'Half', 'Chaser', 'Nightcap',
  // the body, regrettably
  'Bogey', 'Belch', 'Burp', 'Parp', 'Guff', 'Toot', 'Bumfluff', 'Earwax', 'Dandruff', 'Verruca', 'Corns', 'Boil',
  'Wart', 'Scab', 'Gusset', 'Skidmark', 'Drool', 'Dribble', 'Snot', 'Phlegm', 'Gob', 'Spittle', 'Pong', 'Whiff',
  'Stench', 'Honk', 'Niff', 'Fug', 'Sweat', 'Trump', 'Wind', 'Bunghole', 'Squits', 'Bellybutton', 'Nostril',
  // the house and garden
  'Doily', 'Teacosy', 'Antimacassar', 'Mop', 'Kettle', 'Toaster', 'Hoover', 'Doormat', 'Flannel', 'Loofah',
  'Plunger', 'Ballcock', 'U-Bend', 'Grout', 'Lino', 'Pebbledash', 'Shed', 'Gazebo', 'Rockery', 'Gnome', 'Birdbath',
  'Compost', 'Hosepipe', 'Trellis', 'Wheelbarrow', 'Doorstop', 'Lampshade', 'Settee', 'Pouffe', 'Dishcloth',
  'Tupperware', 'Biscuit Tin', 'Fondue', 'Sideboard', 'Draught Excluder', 'Cistern', 'Bidet', 'Bedpan', 'Potty'];
const FN_WHOLE = ['Hold Your Water', 'Bad Oyster', 'No Refunds', 'The Deacon', 'Sea Legs', 'Low Tide', 'Wet Sock',
  'Second Helping', 'Brass Knuckles', 'The Undertow', 'Big Trouble', 'Pay The Man', 'Salt In The Wound',
  'Short Fuse', 'Last Orders', 'Mean Gravy', 'The Bishop', 'Cellar Door', 'Bottom Feeder', 'Wet Work',
  'Soggy Bottom', 'Free Refills', 'Wrong Trousers', 'The Smell', 'Not Now Barry', 'Tuesday', 'Ask Your Mother',
  'Fish Supper', 'Moist', 'The Plumber', 'Damp Patch', 'No Fixed Abode', 'The Accident', 'Previous Convictions',
  'Mind The Step', 'Gone Off', 'Best Before', 'Under Protest', 'Fishfingers', 'Bumshell', 'Pinchalot', 'Squirt',
  'Unpaid Invoice', 'Leaky Bucket', 'The Smell Of Low Tide', 'Wet Wipe',
  'Mind Your Business', 'Not Tonight', 'Back Of The Net', 'Two For One', 'Happy Hour', 'Pub Quiz', 'Kebab At Two',
  'Night Bus', 'Bin Day', 'Damp Squib', 'Clean Plate', 'Gravy Train', 'Odd Socks', 'Loose Change', 'Lost Property',
  'Out Of Order', 'Wet Floor', 'Small Print', 'Terms And Conditions', 'Batteries Not Included', 'Some Assembly Required',
  'No Returns', 'Bargain Bin', 'Reduced To Clear', 'Past Its Date', 'Use By', 'Leftovers', 'Doggy Bag',
  'Fish Head Soup', 'Belly Flop', 'Bomb Dive', 'Deep End', 'No Running', 'No Heavy Petting', 'Lifeguard Off Duty',
  'Verruca Sock', 'Chlorine', 'The Shallow End', 'Wave Machine', 'Ice Cream Van', 'Ninety-Nine', 'Brain Freeze',
  'Sunburn', 'Factor Fifty', 'Sand In Places', 'Wet Dog', 'Donkey Ride', 'Pier Pressure', 'Amusements',
  'Tuppenny Pusher', 'Bingo Wings', 'Full House', 'Legs Eleven', 'Clickety Click', 'Unlucky For Some', 'Dirty Gertie',
  'Trouser Cough', 'Follow Through', 'Number Two', 'Pull My Finger', 'Who Dealt It', 'Silent But Deadly',
  'The Squits', 'Morning After', 'Dodgy Prawn', 'Bad Mussel', 'Raw Deal', 'Undercooked', 'Food Poisoning',
  'Bucket By The Bed', 'Blocked Drain', 'Overflow', 'Backed Up', 'Plumber\'s Crack', 'Builder\'s Tea',
  'Kettle\'s On', 'Biscuit Tin', 'Sewing Kit', 'Lid Missing', 'Junk Drawer', 'Spare Key', 'Under The Mat',
  'Neighbour From Hell', 'Curtain Twitcher', 'Bin Juice', 'Cold Tea', 'Skin On The Custard', 'Lumpy Gravy',
  'Grey Area', 'Hard Shoulder', 'Contraflow', 'Road Works', 'Speed Bump', 'Pothole', 'Rush Hour', 'Delayed',
  'Replacement Bus Service', 'Leaves On The Line', 'Ticket Inspector', 'Out Of Office', 'Reply All',
  'Per My Last Email', 'Circle Back', 'Away Day', 'Big Dave', 'Small Dave', 'Medium Dave', 'Other Dave',
  'No Relation', 'Heavy Breather', 'Wrong Number', 'Number Withheld', 'Dead Air', 'Last Chance Saloon',
  'Closing Time', 'One For The Road', 'Hair Of The Dog', 'Kebab Shop', 'Chip Shop Curry', 'Salt And Vinegar',
  'Extra Crispy', 'Scraps Please', 'Mushy Peas', 'Pickled Onion', 'Brown Sauce', 'Spotted Dick', 'Toad In The Hole',
  'Bubble And Squeak', 'Bangers', 'Jellied Eels', 'Whelk Stall', 'Seafood Diet', 'Catch Of The Day', 'Market Price',
  'Fresh This Morning', 'Smells Fine To Me', 'Sniff Test', 'Ten Second Rule', 'Dropped It', 'Mind Your Fingers',
  'Do Not Tap The Glass', 'Do Not Feed', 'Staff Only', 'Wet Paint', 'Beware Of The Shrimp', 'Ring For Service',
  'Shut Up And Pinch', 'Talk To The Claw', 'Pinch Of Salt', 'Shell Suit', 'Shellfish Behaviour', 'Bad Day At The Office',
  'Sunday Best', 'Mother\'s Ruin', 'Tea Leaf', 'Dog\'s Dinner', 'Pig\'s Ear', 'Cat\'s Pyjamas', 'Bee\'s Knees',
  'Full Monty', 'Bob\'s Your Uncle', 'Fanny\'s Your Aunt', 'Cream Crackered', 'Knackered', 'Gobsmacked',
  'Chuffed', 'Gutted', 'Skint', 'Minted', 'Proper Job', 'Job\'s A Good\'un', 'All Mouth', 'No Trousers',
  'Kitchen Sink', 'Slippers', 'Dressing Gown', 'Hot Water Bottle', 'Bath Night', 'Rubber Duck', 'Soap On A Rope'];
// Plain first names, for "Keith Bisque" (the shellfish is the surname).
const FN_FIRST = ['Keith', 'Brenda', 'Trevor', 'Doreen', 'Gary', 'Sandra', 'Clive', 'Maureen', 'Derek', 'Pam',
  'Nigel', 'Barry', 'Shirley', 'Dennis', 'Lorraine', 'Terry', 'Glenys', 'Malcolm', 'Brian', 'Hilda',
  'Alan', 'Graham', 'Colin', 'Steve', 'Dave', 'Mick', 'Phil', 'Roy', 'Ron', 'Ken', 'Les', 'Reg', 'Sid', 'Vic',
  'Ted', 'Bert', 'Alf', 'Norman', 'Eric', 'Ernie', 'Wendy', 'Carol', 'Janice', 'Linda', 'Jackie', 'Tracey',
  'Debbie', 'Sharon', 'Julie', 'Karen', 'Elaine', 'Beryl', 'Edna', 'Ethel', 'Gladys', 'Ivy', 'Joan', 'Iris',
  'Peggy', 'Vera', 'Margaret', 'Pauline', 'Gail', 'Bernard', 'Cyril', 'Desmond', 'Rodney', 'Roger', 'Neville',
  'Lionel', 'Howard', 'Kenneth', 'Leslie', 'Geoff', 'Ray', 'Dougie', 'Gareth', 'Rhys', 'Hamish', 'Morag',
  'Fergus', 'Shona', 'Brendan', 'Noreen', 'Kathleen', 'Gordon', 'Duncan', 'Moira', 'Agnes', 'Mabel', 'Florence',
  'Stanley', 'Wilfred', 'Herbert', 'Percy', 'Archie', 'Lenny', 'Donna', 'Kevin', 'Wayne', 'Darren', 'Jason',
  'Lee', 'Dean', 'Craig', 'Mandy', 'Kelly', 'Stacey', 'Leanne', 'Gemma', 'Jade', 'Chantelle', 'Kylie', 'Sue'];

// ------------------------------------------------------------ the three species

// Each species: puns (whole names), titles and words to mix in, nouns for
// "Gravy the Prawn", and epithets of its own.
const FN_SPECIES = {
  shrimp: {
    puns: ['Shrimp Daddy', 'Prawn Again', 'Krill Bill', 'Shrimply The Best', 'Prawn To Lose', 'Shrimpin\' Ain\'t Easy',
      'The Prawnbroker', 'Little Shrimpy', 'Shrimp Dog Millionaire', 'Prawnography', 'Shrimp Chimp', 'Prawn Free',
      'Krillionaire', 'Shrimply Red', 'The Prawn Ranger', 'Prawn Star', 'Krill Switch', 'Shrimp Tease',
      'The Prawn Identity', 'The Prawn Supremacy', 'Shrimp Kicks', 'Prawn Shop', 'Prawn Of The Dead', 'Krilljoy',
      'Shrimpossible', 'Prawnce Charming', 'Shrimp Fiction', 'The Big Prawn', 'Prawn To Be Wild', 'Shrimply Irresistible',
      'Krill Me Softly', 'Sir Prawnsalot', 'Shrimpstiltskin', 'Prawnzilla', 'Shrimp Heaven', 'The Prawnfather',
      'The Shrimpire Strikes Back', 'Brine And Dandy', 'Krill Seeker', 'Shrimp Ahoy', 'Prawn Wild', 'Shrimp Lord',
      'Prawn Slinger', 'Tiny Terror', 'Pocket Rocket', 'Bite Size', 'Half Pint', 'Popcorn Shrimp', 'Tempura Tantrum',
      'Cocktail Sauce', 'Scampi Champ', 'Garlic Butter', 'Krill Bill Vol. 2', 'Prawn Cocktail', 'Shrimp On The Barbie',
      'Prawn Cracker', 'Prawn In The Morning', 'Shrimp Skimp', 'Krill Of The Wild', 'Prawnchy', 'Pink Panic',
      'Shrimpin\' Fool', 'Prawnstar Supreme', 'Shrimp Biscuit', 'Krill Kill Kill', 'Prawn Ultimatum', 'Shrimp Wrap',
      'The Shrimp Reaper', 'Prawn Gone Wild', 'Small Fry', 'Shrimp Floyd', 'Prawn Of A New Day', 'Prawnbroke',
      'Krill Monster', 'Shrimp Happens', 'Shrimply Unbeatable', 'The Big Shrimpin\'', 'Prawn Again Prawn Again'],
    titles: ['Tiny', 'Little', 'Lil\'', 'Pocket', 'Pint-Sized', 'Young', 'Baby', 'Wee', 'Kid', 'Itsy', 'Teeny',
      'Mini', 'Bantam', 'Featherweight', 'Pink', 'Tiger', 'King'],
    words: ['Prawn', 'Krill', 'Scampi', 'Tiger', 'Pinky', 'Shrimpkin', 'Popcorn', 'Cocktail', 'Tempura', 'Whisker',
      'Feeler', 'Flicker', 'Twitch', 'Wiggle', 'Skitter', 'Morsel', 'Tiddler', 'Titch', 'Nipper', 'Pipsqueak',
      'Peanut', 'Tadpole', 'Gnat', 'Flea', 'Snip', 'Zip', 'Fizz', 'Sherbet', 'Bubblegum', 'Prawncracker', 'Antenna',
      'Flick', 'Skip', 'Hop', 'Sprinkle', 'Smidge', 'Crumb', 'Button', 'Thumbtack', 'Dinky'],
    nouns: ['Prawn', 'Shrimp', 'Shrimp', 'Prawn', 'Krill'],
    epithets: ['the Pocket Rocket', 'Small But Rude', 'the Bite-Sized Bastard', 'the Tiny Terror', 'Who Punches Up',
      'the Half-Pint Hazard', 'the Cocktail Menace', 'the Pink Peril', 'Fun-Sized', 'the Little Bastard',
      'Who Is Bigger Than It Looks', 'the Thimbleweight Threat', 'the Garnish', 'Not a Starter'],
  },
  crayfish: {
    puns: ['Crawdaddy', 'Mudbug', 'Craymaker', 'Crayzy Horse', 'Crawful', 'Cray Charles Bronson', 'Crayday',
      'Crayola', 'Crawl Of Duty', 'Crayfish Fingers', 'Mudbug Malone', 'Cray Of Light', 'Crawberry', 'Bucket Crawler',
      'Mudbug Mafia', 'Crawdad Daddy', 'Cray Away', 'Crays Of Thunder', 'Crayzy Train', 'Crawsome', 'The Crawfather',
      'Cray Day Mayday', 'Crayfish Supper', 'Mudbug Messiah', 'The Crawful Truth', 'Craycation', 'Crawdaddy Cool',
      'Cray Cray', 'Mudbug Jones', 'Crawl Space', 'Crawlin\' King Snake', 'Crayon Box', 'Creepy Crawly',
      'Crawl Me Maybe', 'Crawdad Holler', 'Mud Pie', 'Ditch Witch', 'Creek Freak', 'The Mudbug Express',
      'Crayzy Eights', 'Crayfish Pie', 'Boiled Alive', 'Bucket List', 'Last Of The Mudbugs', 'Cray Fever',
      'Mudslinger', 'Crawl Of The Wild', 'Crayvolution', 'Crawstruck', 'Pinch Me Gently', 'Bottom Of The Creek',
      'Ditchwater', 'Silt Happens', 'Mud Wrestler', 'Mud Butt', 'Creek Rat', 'Cray Gun', 'Burrow Boss',
      'Chimney Sweep', 'Mud Chimney', 'Tail Pincher', 'Up The Creek', 'No Paddle', 'Yabby Doo', 'Yabba Dabba Crawl',
      'Crawl Before You Walk', 'Crayzy Like A Fox', 'Mud In Your Eye', 'Stuck In The Mud', 'Crawl Night Long',
      'Crawdad Of Doom', 'Muddy Waters Run Deep', 'Bucket Of Trouble', 'Drainspotting', 'The Crawl Of Fame',
      'Crawful Waffle', 'Cray Bans'],
    titles: ['Muddy', 'Creek', 'Ditch', 'Swamp', 'Bucket', 'Bog', 'Backwater', 'Mucky', 'Gully', 'Drain', 'Sewer',
      'Pond', 'Puddle', 'Burrow', 'Crawlin\''],
    words: ['Crawdad', 'Mudbug', 'Crawfish', 'Yabby', 'Ditch', 'Creek', 'Silt', 'Mud', 'Chimney', 'Burrow',
      'Culvert', 'Puddle', 'Bucket', 'Pail', 'Sludgeworth', 'Muckle', 'Bog', 'Fen', 'Marsh', 'Drain', 'Gully',
      'Gutter', 'Swamp', 'Reed', 'Rush', 'Pond', 'Mire', 'Clay', 'Loam', 'Clod', 'Sump', 'Drainpipe', 'Duckweed',
      'Frogspawn', 'Leech', 'Newt', 'Waterboatman', 'Pondskater', 'Mudflap', 'Wader'],
    nouns: ['Crawdad', 'Crayfish', 'Mudbug', 'Crawdad', 'Yabby'],
    epithets: ['the Mudbug Menace', 'King of the Creek', 'the Ditch Demon', 'Who Came Up the Drain',
      'the Bucket Escapee', 'Terror of the Culvert', 'the Burrow Bruiser', 'the Pride of the Ditch', 'Fresh From the Pond',
      'the Silt Slinger', 'Who Lives in a Chimney', 'the Bucketweight Bully', 'the Backwater Brawler'],
  },
  lobster: {
    puns: ['Lobstradamus', 'Clawdius', 'Lobsterpiece', 'The Thermidor', 'Clawzilla', 'Lobzilla', 'Clawsome',
      'Claw And Order', 'Lob Gob', 'Sir Clawsalot', 'Lobster Mobster', 'Claw Enforcement', 'The Pot Dodger',
      'Rock Lobstah', 'Claws Of Steel', 'Lobsterlutely', 'Shell Of A Time', 'The Lobfather', 'Claws For Concern',
      'Claws Célèbre', 'Santa Claws', 'Clawstrophobia', 'Pot Luck', 'The Butter Bath', 'Lobsterella', 'Claw Daddy',
      'Big Red', 'Lobster Roll', 'Rock And Lobster', 'Lobsterminator', 'The Clawshank Redemption', 'Lob Of Ages',
      'Claw Abiding Citizen', 'Clawd Nine', 'The Claw Of Averages', 'Lobster Quadrille', 'Thermidor Ultra',
      'Claws And Effect', 'Lobstar', 'Lobstrocity', 'The Claw Firm', 'Claw School', 'Pot Shot', 'Pot Boiler',
      'Boiling Point', 'Bisque Business', 'Red Alert', 'Langoustine Machine', 'Homarus Rex', 'Clawlossus', 'Lobstorm',
      'Clawmageddon', 'The Big Pinch', 'Claw Of The Jungle', 'Lobotomy', 'Tail Of Two Cities', 'Butter Me Up',
      'Clawful Behaviour', 'The Lobsteroid', 'Claws Of Death', 'Lobster Lager', 'Pinch And Judy', 'Claw Blimey',
      'Clawdette', 'Lobby Bobby', 'Lob On', 'Lob Job', 'The Shell Game', 'Hot Water', 'Into The Pot',
      'Not On The Menu', 'Surf And Turf', 'Claws Out', 'Big Claw Energy', 'Lobster Bib', 'Clawberry Fool',
      'The Crusher', 'Pot Noodle Of The Sea'],
    titles: ['Big', 'Old', 'Sir', 'Lord', 'Baron', 'Grand', 'Admiral', 'Commodore', 'King', 'Duke', 'Chef', 'Red',
      'Scarlet', 'Lady', 'Two-Claw', 'Massive', 'Monsieur'],
    words: ['Thermidor', 'Bisque', 'Langoustine', 'Homard', 'Claw', 'Crusher', 'Pincer', 'Cracker', 'Butter', 'Pot',
      'Creel', 'Trap', 'Buoy', 'Rockpool', 'Kelp', 'Carapace', 'Tail', 'Scarlet', 'Crimson', 'Lobsterman', 'Newburg',
      'Brioche', 'Coral', 'Tomalley', 'Cauldron', 'Kettle', 'Ladle', 'Bib', 'Nutcracker', 'Fork', 'Lemon Wedge',
      'Sea Salt', 'Drawn Butter', 'Bouillabaisse', 'Truffle', 'Caviar', 'Sommelier', 'Gratuity', 'Tablecloth', 'Menu'],
    nouns: ['Lobster', 'Lobster', 'Lobster', 'Langoustine', 'Homard'],
    epithets: ['the Big Red', 'the Butter-Basted Brute', 'Who Escaped the Pot', 'the Market Price',
      'the Crimson Crusher', 'Lord of the Rockpool', 'the Hundred-Year Claw', 'the Cauldronweight Colossus',
      'Who Will Not Be Boiled', 'the Scarlet Scourge', 'the Main Course', 'the Expensive One', 'Served With Butter'],
  },
};

// ------------------------------------------------------------ home towns

// Each town: titles and words to mix in, whole names, first names, epithets.
const FN_TOWNS = {
  'Gullmarch': { // cellar fights under the Quay; quiet money, northern mouths
    titles: ['Our', 'Big', 'Mucky', 'Cellar', 'Owd', 'Dock', 'Rough', 'Grim', 'Barmy', 'Mardy', 'Nesh', 'Reet'],
    words: ['Kev', 'Sandra', 'Pete', 'Dobbin', 'Gristle', 'Quayside', 'Slag', 'Ginnel', 'Tripe', 'Mardy', 'Barm',
      'Ferret', 'Whippet', 'Clog', 'Flat Cap', 'Mither', 'Nesh', 'Chip Butty', 'Black Pudding', 'Pie', 'Gravy',
      'Mushy', 'Brass', 'Mill', 'Cobble', 'Soot', 'Coal', 'Pigeon', 'Lad', 'Lass'],
    whole: ['Our Kev', 'Big Sandra', 'Mucky Pete', 'Cellar Jack', 'Nowt Special', 'Mardy Bum', 'Ee By Gum',
      'Tripe And Onions', 'Grim Up North', 'Gullmarch Nan', 'Pie Barm', 'Proper Gobshite', 'Quiet Money',
      'Eh Up', 'Nowt Taken', 'Chip Butty', 'Gravy Boat', 'Brass Monkeys', 'Ferret Down Trousers', 'Cellar Rat',
      'Owt For Nowt', 'Reet Grand', 'Clogs Off', 'Stop Mithering', 'Put T\'Kettle On', 'Tha Knows', 'By Eck',
      'Whippet Lord', 'Ginnel Rat', 'Our Lass', 'Pigeon Fancier', 'Flat Cap Frank', 'Soot In The Gravy',
      'Hard As Nails', 'Mucky Weekend', 'Where There\'s Muck', 'Pie And Peas'],
    first: ['Kev', 'Sandra', 'Pete', 'Mavis', 'Stan', 'Bev', 'Wayne', 'Shaz', 'Tez', 'Kath', 'Ged', 'Jacko', 'Brenda',
      'Albert', 'Elsie', 'Walter'],
    epithets: ['the Gullmarch Hammer', 'the Cellar King', 'the Pride of the Quay', 'the Gullmarch Gobshite',
      'the Cellar Rat', 'Who Wants Nowt', 'the Quayside Clogger', 'Hard as Owt', 'the Ginnel Brawler'],
  },
  'Bayou Black': { // the loser gets cooked
    titles: ['T-', 'Big', 'Lil\'', 'Parrain', 'Tante', 'Nonc', 'Mamère', 'Pépère', 'Cher', 'Ti-'],
    words: ['Boudin', 'Roux', 'Gumbo', 'Mudbug', 'Cayenne', 'Gator', 'Couillon', 'Jambalaya', 'Crawdad', 'Pirogue',
      'Andouille', 'Tasso', 'Beignet', 'Chicory', 'Okra', 'Filé', 'Zydeco', 'Lagniappe', 'Remoulade', 'Praline',
      'Cracklin\'', 'Maque Choux', 'Étouffée', 'Fricassée', 'Bouillie', 'Cypress', 'Levee', 'Skeeter', 'Nutria',
      'Washboard'],
    whole: ['T-Boy', 'Gator Bait', 'Étouffée', 'Couillon', 'Pass A Good Time', 'Fais Do-Do', 'Boil Me Gently',
      'Second Line', 'Hot Sauce', 'Pot Ready', 'Swamp Ass', 'Cooking Tonight', 'Mudbug Marcel',
      'Lagniappe', 'Mais La', 'Crawfish Boil', 'Zydeco Thunder', 'Dirty Rice', 'Hot Boudin', 'Pass The Hot Sauce',
      'Mud Supper', 'Bon Appétit', 'Bayou Bad Boy', 'Skeeter Bite', 'Gator Got Him', 'Red Beans Monday',
      'Cracklin\' Jack', 'Cayenne Kid', 'Too Much Roux', 'Washboard Willie', 'Pot Liquor', 'Spice It Up'],
    first: ['Marcel', 'Boudreaux', 'Thibodeaux', 'Clotile', 'Alcide', 'Odile', 'Pierre', 'Antoine', 'Delphine',
      'Hippolyte', 'Euphemie', 'Placide', 'Ti-Jean', 'Octave', 'Azalie', 'Ulysse'],
    epithets: ['the Bayou Butcher', 'the Pride of the Pot', 'the Couillon from Bayou Black', 'the Cajun Steam Train',
      'the Pride of the Boil', 'Who Will Be Gumbo Tonight', 'the Zydeco Brawler', 'Hot from the Pot', 'the Levee Breaker'],
  },
  'Iskar': { // punk, biker, metal; the crowd fights the shrimp
    titles: ['Black', 'Grim', 'Iron', 'Doom', 'Lord', 'Rotten', 'Dead', 'Filthy', 'Toxic', 'Feral', 'Vile'],
    words: ['Shellraiser', 'Krillhammer', 'Carapace', 'Molt', 'Spike', 'Riot', 'Mosh', 'Grinder', 'Rivet', 'Spit',
      'Thrash', 'Sludge', 'Grindcore', 'Distortion', 'Amp', 'Stud', 'Leather', 'Chain', 'Skull', 'Fuzz', 'Crust',
      'Gutter', 'Bile', 'Rust', 'Blight', 'Plague', 'Mange', 'Scab', 'Static', 'Tinnitus'],
    whole: ['Shellraiser', 'Krillhammer', 'Exoskeletor', 'Carapace Of Doom', 'Molt Grinder', 'Black Brine',
      'Ripped Antenna', 'Sid Brineous', 'Wall Of Death', 'Kick Out The Claws', 'Eat The Rich', 'Born To Lose',
      'Gob On It', 'Feedback', 'Two Pints Of Blood', 'Smash The Tank', 'No Future', 'Anarchy In The Basin',
      'Crust Punk', 'Stage Dive', 'Broken Bottle', 'Safety Pin', 'Volume Eleven', 'Blast Beat', 'Feedback Loop',
      'Bin Fire', 'Bad Teeth', 'Stitches', 'Dead Battery', 'Gig Bus', 'Tinnitus', 'Circle Pit', 'Bleed The Tank',
      'Doom Shrimp', 'Shell Of A Bastard', 'Rot In The Pot', 'Total Carapace', 'Blasphemous Bisque'],
    first: ['Spike', 'Rat', 'Grimm', 'Vex', 'Hex', 'Dog', 'Grub', 'Nails', 'Mange', 'Scab', 'Bones', 'Cutter',
      'Razor', 'Crow', 'Tank', 'Riot'],
    epithets: ['the Iskar Bastard', 'Destroyer of Tanks', 'the Shell of the Apocalypse', 'the Mosh Pit Menace',
      'the Crust Lord', 'Who Bit the Promoter', 'the Amp Smasher', 'Banned From Every Venue', 'the Feral Phantom'],
  },
  'Bell Sound': { // a sound system nobody has the courage to stop
    titles: ['DJ', 'MC', 'Big', 'Selector', 'Junior', 'Lil', 'Sound Boy', 'Don', 'Rude'],
    words: ['Antennae', 'Bassline', 'Woofer', 'Molt', 'Wobble', 'Rewind', 'Dubplate', 'Skank', 'Riddim', 'Bleep',
      'Speaker', 'Stack', 'Vinyl', 'Needle', 'Crossfader', 'Strobe', 'Smoke', 'Glowstick', 'Whistle', 'Airhorn',
      'Sampler', 'Breakbeat', 'Jungle', 'Garage', 'Subsonic', 'Treble', 'Reverb', 'Echo', 'Lazer', 'Rave'],
    whole: ['Big Tune', 'Sub Woofer', 'Bassline Brian', 'Pull Up', 'Hands In The Air', 'Drop The Bass',
      'Wobble Monster', 'Strobe Light', 'Afters', 'Big Fish Little Fish', 'Cardboard Box', 'Raving Pickle',
      'Bass Face', 'Big Up', 'Wheel It Up', 'Selecta', 'Airhorn', 'Glowstick', 'Two Step', 'Lock In',
      'Big Speaker Energy', 'Back To Back', 'One More Tune', 'Dancefloor Casualty', 'Proper Rinse', 'Sound Clash',
      'Rewind Selector', 'Dubplate Special', 'Reload', 'Bassbin Bandit', 'Smoke Machine', 'Big Shrimp Little Shrimp'],
    first: ['Dazza', 'Jules', 'Marcus', 'Shaz', 'Tunde', 'Leroy', 'Kemi', 'Desmond', 'Paulette', 'Winston', 'Shanice',
      'Kwame', 'Delroy', 'Marcia', 'Errol', 'Jodie'],
    epithets: ['the Bell Sound Selector', 'Lord of the Dance-Off', 'the Bassline Brawler', 'the Midnight Raver',
      'the Airhorn Assassin', 'Who Wheeled It Up', 'King of the Sound Clash', 'the Bassbin Bruiser', 'Still Up From Saturday'],
  },
  'Longacre': { // they wrestle their own shrimp before breakfast
    titles: ['Farmer', 'Big', 'Old', 'Muddy', 'Hay', 'Young', 'Gaffer', 'Ploughman', 'Squire', 'Swede'],
    words: ['Fencepost', 'Silage', 'Tractor', 'Muckspreader', 'Turnip', 'Haybale', 'Gatepost', 'Furrow', 'Slurry', 'Mangold',
      'Pitchfork', 'Hayloft', 'Scarecrow', 'Cider', 'Pigswill', 'Muck', 'Clod', 'Harrow', 'Thresher', 'Swede',
      'Marrow', 'Cowshed', 'Byre', 'Bramble', 'Stile', 'Hedgerow', 'Baler', 'Trough', 'Dung', 'Udder'],
    whole: ['Fencepost', 'Muckspreader', 'Combine Harvey', 'Big Hay', 'Slurry Pit', 'Turnip Twins', 'Ooh Arr',
      'Up The Ploughed Field', 'Cow Pat', 'Shut That Gate', 'Agricultural', 'Barn Door', 'Muck Heap', 'Big Marrow',
      'Prize Marrow', 'Mind The Bull', 'Gate Open', 'Swede Basher', 'Pig Swill', 'Hay Fever', 'Farmers Market',
      'Turnip Townshend', 'Muddy Boots', 'Up With The Lark', 'Rooster Booster', 'Tractor Pull', 'Cider Breakfast',
      'Green Wellies', 'Silage Season', 'Lambing Time', 'Cow Tipper', 'Village Idiot', 'Bale Of Hay'],
    first: ['Jethro', 'Dorcas', 'Seth', 'Ezra', 'Maud', 'Amos', 'Silas', 'Mercy', 'Obadiah', 'Tabitha', 'Jebediah',
      'Hepzibah', 'Josiah', 'Nell', 'Abel', 'Ruth'],
    epithets: ['the Longacre Ox', 'the Ploughman', 'the Pride of the Furrow', 'Wrestler of Fence Posts',
      'the Prize Marrow', 'Who Rose With the Cockerel', 'the Pitchfork Puncher', 'the Silage Slammer', 'Strong as a Bull'],
  },
  'Orra Lakes': { // runs the book. Allegedly.
    titles: ['Two-Claws', 'Quiet', 'Lucky', 'Fat', 'Mister', 'Cousin', 'Fast', 'Sharp', 'Smooth', 'Nervous', 'Honest'],
    words: ['Lenny', 'Sal', 'Tony', 'Ledger', 'Odds', 'Cash', 'Bookie', 'Vig', 'Marker', 'Dice',
      'Skim', 'Juice', 'Muscle', 'Tab', 'Bagman', 'Racket', 'Grift', 'Mark', 'Tout', 'Ringer', 'Wire', 'Payoff',
      'Fence', 'Shill', 'Snitch', 'Alibi', 'Laundry', 'Envelope', 'Favour', 'Fingers'],
    whole: ['Two-Claws', 'The Accountant', 'The Bookie', 'Quiet Lenny', 'Lenny The Net', 'Allegedly',
      'Nothing To See', 'The Fix', 'Points Shaver', 'Cement Shoes', 'Bent Copper', 'Off The Books', 'Short Odds',
      'The Ringer', 'Fixed Odds', 'No Comment', 'Sleeps With The Fishes', 'Bag Man', 'Collection Day', 'Wasn\'t Me',
      'Witness Protection', 'Paid In Full', 'Under The Table', 'Grease The Wheels', 'Nice Little Business',
      'Shame If Something Happened', 'Kneecaps', 'Protection Money', 'Dead Cert', 'Each Way Bet', 'The Long Shot',
      'Brown Envelope', 'Fell Off A Lorry', 'Cash Only', 'Never Heard Of Him'],
    first: ['Lenny', 'Sal', 'Frankie', 'Vin', 'Rita', 'Benny', 'Mickey', 'Eddie', 'Lou', 'Dutch', 'Moe', 'Fingers',
      'Bugsy', 'Dolly', 'Ace', 'Tommy'],
    epithets: ['the Orra Lakes Ledger', 'Who Was Never Here', 'the Fixer', 'the Man with the Book',
      'Who Knows a Guy', 'the Each-Way Bandit', 'Who Saw Nothing', 'the Bagman', 'Who Owes Nobody (Now)'],
  },
  'Old Keep': { // disapproves, and has bought the best seats
    titles: ['Sir', 'Dame', 'Lady', 'His Grace', 'The Honourable', 'Baron', 'Baroness', 'Colonel', 'Canon', 'Lord'],
    words: ['Reginald', 'Cressida', 'Silt', 'Brinesworth', 'Pinchington', 'Montague', 'Fortescue', 'Mothball', 'Gout', 'Portcullis',
      'Snuff', 'Monocle', 'Cravat', 'Gaiters', 'Ermine', 'Decanter', 'Claret', 'Quill', 'Sherry', 'Pettigrew',
      'Featherstonehaugh', 'Cholmondeley', 'Ramsbottom', 'Codsworth', 'Winterbottom', 'Pomfrey', 'Tweed', 'Stilton',
      'Brandy', 'Footstool'],
    whole: ['Sir Reginald Brine', 'Lady Cressida Pinch', 'His Grace The Duke Of Silt', 'The Honourable Gout',
      'Strongly Worded Letter', 'Disapproval', 'Not In My Day', 'The Old Keep Objection', 'Mothballs',
      'Most Irregular', 'I Say', 'Harrumph', 'The Done Thing', 'Letter To The Editor', 'Hereditary Gout',
      'Fainting Couch', 'Disgusted Of Old Keep', 'Not Our Sort', 'Proper Channels', 'Port And Stilton',
      'Smelling Salts', 'Shooting Stick', 'Dress Code', 'Members Only', 'Frightfully Rude', 'Bad Form', 'Pip Pip',
      'Colonel Codsworth', 'The Dowager', 'Entailed Estate'],
    first: ['Reginald', 'Cressida', 'Algernon', 'Henrietta', 'Peregrine', 'Hyacinth', 'Montgomery', 'Lavinia', 'Bertram',
      'Euphemia', 'Ptolemy', 'Araminta', 'Archibald', 'Gwendolen', 'Bartholomew', 'Constance'],
    epithets: ['of the Old Keep Disapprovers', 'the Gouty Baron', 'Who Has Complained', 'the Pride of the Portcullis',
      'Who Wrote to the Council', 'the Disgusted', 'the Last of the Line', 'Who Has Seen Better', 'the Frightful'],
  },
  'Altair': { // yacht money; obscenity that went to boarding school
    titles: ['Viscount', 'Lord', 'Sir', 'Lady', 'The Hon.', 'Captain', 'Marquess', 'Earl', 'Little Lord', 'Commodore'],
    words: ['Bottomsley', 'Clawsworth', 'Fanshawe', 'Shellington', 'Tittering', 'Knobbe', 'Wetherby-Bumley', 'Pimms', 'Regatta', 'Yacht',
      'Gilet', 'Polo', 'Chalet', 'Champers', 'Loafers', 'Spinnaker', 'Marina', 'Chinos', 'Ponsonby', 'Smythe',
      'Fotheringay', 'Pemberton', 'Wigglesworth', 'Snodgrass', 'Fitzwilliam', 'Cufflink', 'Croquet', 'Lacrosse',
      'Prosecco', 'Trust'],
    whole: ['Viscount Bottomsley', 'Lord Fanny Shellington', 'Sir Clawsworth-Bumley', 'The Hon. Knobbe',
      'Daddy\'s Yacht', 'Trust Fund', 'Rah', 'Chundering Rupert', 'Pimms O\'Clock', 'Old Boy', 'Auspicious',
      'Lady Titmarsh-Wetly', 'Bunter', 'Gap Yah', 'Daddy\'s Card', 'Ski Season', 'Jolly Hockey Sticks',
      'Hooray Henry', 'Absolute Unit', 'Inherited', 'Pony Club', 'Chalet Girl', 'Port Out Starboard Home',
      'Old Money', 'New Money', 'Yah Yah', 'Tiddly Pom', 'Champagne Problems', 'Second Home', 'Boat Shoes',
      'Rowing Blue', 'Tuck Shop'],
    first: ['Rupert', 'Tarquin', 'Octavia', 'Hugo', 'Persephone', 'Barnaby', 'Jemima', 'Cosmo', 'Allegra', 'Felix',
      'Horatio', 'Clementine', 'Monty', 'Hermione', 'Jolyon', 'Ottilie'],
    epithets: ['the Altair Bounder', 'of the Royal Yacht Club', 'the Cad', 'Whose Astrologer Says Tonight',
      'Whose Daddy Owns the Tank', 'the Champagne Bruiser', 'of the Lower Fifth', 'the Rotter', 'the Absolute Bounder'],
  },
  'Blue Sky Coast': { // fight the winner; skill issue
    titles: ['Big', 'Chad', 'Bro', 'Swole', 'Lil', 'Coach', 'Captain', 'Thicc', 'Jacked', 'Ripped'],
    words: ['Brody', 'Chad', 'Kyle', 'Gains', 'Pump', 'Keg', 'Shredz', 'Protein', 'Hydro', 'Bench',
      'Creatine', 'Shaker', 'Tank Top', 'Flex', 'Lats', 'Delts', 'Bulk', 'Cut', 'Reps', 'Spotter', 'Pong',
      'Solo Cup', 'Tan', 'Visor', 'Flip Flop', 'Boardshorts', 'Surfwax', 'Smoothie', 'Wingspan', 'Squat'],
    whole: ['Skill Issue', 'Chad Pinchley', 'Big Brody', 'No Days Off', 'Gym Shrimp', 'Swole Patrol', 'Keg Stand',
      'Do You Even Molt', 'Leg Day', 'Pre-Workout', 'Built Different', 'Touch Grass', 'Send It', 'Bro Science',
      'Spot Me Bro', 'Light Weight Baby', 'Bulking Season', 'Cheat Day', 'Pump Cover', 'Never Skip', 'Rise And Grind',
      'Beast Mode', 'Bro Code', 'Beer Pong', 'Shotgun', 'Frat Row', 'Rager', 'Pregame', 'Ice Luge', 'Gains Train',
      'Hold My Protein', 'Absolutely Shredded', 'Main Character', 'No Cap'],
    first: ['Kyle', 'Brody', 'Tanner', 'Chad', 'Brayden', 'Kenzie', 'Tyler', 'Chase', 'Hunter', 'Kaylee', 'Blake',
      'Colt', 'Trent', 'Brock', 'Madison', 'Ryder'],
    epithets: ['the Blue Sky Bro', 'Who Will Fight the Winner', 'of Infinite Gains', 'the Keg Stand King',
      'Who Never Skips Leg Day', 'the Spring Break Menace', 'the Creatine Crusher', 'Built Different', 'the Frat Row Fighter'],
  },
  'Myrcene Heights': { // the score is a construct
    titles: ['Comrade', 'Brother', 'Sister', 'Auntie', 'Free', 'Cosmic', 'Gentle', 'Wise', 'Mellow'],
    words: ['Moonbeam', 'Lentil', 'Sage', 'Hemp', 'Patchouli', 'Gravel', 'Haze', 'Nettle', 'Barley', 'Dreads',
      'Tofu', 'Quinoa', 'Kombucha', 'Incense', 'Crystal', 'Chakra', 'Hammock', 'Tie-Dye', 'Bongo', 'Sandals',
      'Allotment', 'Beanbag', 'Mung', 'Lavender', 'Dandelion', 'Rainstick', 'Chickpea', 'Seitan', 'Muesli', 'Yurt'],
    whole: ['Moonbeam', 'Free Shrimp', 'Comrade Claw', 'Lentil', 'Sage Brinewater', 'The Score Is A Construct',
      'Mellow Yellow', 'Good Vibes Only', 'Hemp Rope', 'Sit-In', 'Peace And Pinching', 'Herbal Remedy', 'Spliffy',
      'Namaste', 'Drum Circle', 'Far Out', 'Bad Vibes', 'Kombucha', 'Third Eye', 'Free Love', 'Collective Decision',
      'Consensus Pending', 'Leave No Trace', 'Mung Bean', 'Crystal Healing', 'Smells Like Incense', 'Bare Feet',
      'Hacky Sack', 'Whole Grain', 'Yurt Life', 'Ethically Sourced', 'Shrimp Liberation Front'],
    first: ['Saffron', 'River', 'Juniper', 'Zephyr', 'Willow', 'Dave', 'Rainbow', 'Sunshine', 'Sky', 'Meadow',
      'Moss', 'Steve', 'Fern', 'Lark', 'Bramble', 'Ocean'],
    epithets: ['the Peaceful Puncher', 'Who Signed the Petition', 'of the Heights Collective', 'the Mellow Menace',
      'Who Is Very Chill About It', 'the Barefoot Bruiser', 'of No Fixed Ideology', 'the Compost Crusher', 'Fully Aligned'],
  },
  'Willis Hollows': { // footnotes, mostly
    titles: ['Professor', 'Doctor', 'The Dean', 'Emeritus', 'Visiting Fellow', 'Reader', 'Associate', 'Provost', 'Chancellor'],
    words: ['Footnote', 'Ibid', 'Errata', 'Tenure', 'Appendix', 'Thesis', 'Syllabus', 'Op Cit', 'Peer Review', 'Corduroy',
      'Bibliography', 'Abstract', 'Seminar', 'Lectern', 'Monograph', 'Erratum', 'Marginalia', 'Paradigm', 'Dissertation',
      'Viva', 'Postdoc', 'Endnote', 'Elbow Patch', 'Pipe', 'Quorum', 'Committee', 'Sabbatical', 'Index', 'Preface', 'Codex'],
    whole: ['Ibid', 'Errata', 'Dr Footnote', 'The Dean', 'Op Cit', 'Peer Review', 'Revise And Resubmit',
      'Tenure Track', 'Citation Needed', 'Reviewer Two', 'Et Al', 'Office Hours', 'Sabbatical',
      'Further Research Needed', 'Statistically Significant', 'Small Sample', 'Literature Review', 'See Appendix',
      'Late Submission', 'Unfunded', 'Grant Rejected', 'Conference Wine', 'Viva Voce', 'Footnote Twelve',
      'Lost In Committee', 'Department Politics', 'Emeritus Grump', 'Visiting Lecturer', 'Read The Syllabus',
      'Publish Or Perish', 'Null Hypothesis', 'Confounding Variable'],
    first: ['Bartholomew', 'Prudence', 'Ambrose', 'Cordelia', 'Ignatius', 'Winifred', 'Horace', 'Eustace', 'Philippa',
      'Aldous', 'Rosalind', 'Cuthbert', 'Septimus', 'Ottoline', 'Lancelot', 'Beatrix'],
    epithets: ['PhD', 'the Theory of Violence', 'Author of Twelve Pages on Footwork', 'the Tenured Terror',
      'Who Corrected the Referee', 'the Peer-Reviewed Punisher', 'Author of an Unread Book', 'the Applied Violence',
      'Who Has Notes'],
  },
  'Saint Orisonne': { // it was better in eighty-six
    titles: ['Papa', 'Old', 'Kid', 'Gentleman', 'Mama', 'Le', 'La', 'Vieux', 'Grand', 'Monsieur', 'Madame'],
    words: ['Eighty-Six', 'Bisque', 'Vieux', 'Comeback', 'Glory', 'Bouillon', 'Grand', 'Encore', 'Nostalgie', 'Legend',
      'Rillettes', 'Pastis', 'Baguette', 'Beret', 'Camembert', 'Cassoulet', 'Croissant', 'Accordéon', 'Souvenir',
      'Jadis', 'Autrefois', 'Sepia', 'Gramophone', 'Absinthe', 'Velours', 'Moustache', 'Promenade', 'Boulevard',
      'Pétanque', 'Bistro'],
    whole: ['Kid Eighty-Six', 'The Last Real One', 'Papa Bisque', 'Better Back Then', 'Encore Une Fois',
      'Old School', 'One More Round', 'The Comeback', 'Merde Alors', 'Bouillabaisse', 'Before Your Time',
      'C\'était Mieux Avant', 'Jadis', 'Back In My Day', 'Them Were Days', 'The Old Gloves', 'Last Dance',
      'Faded Poster', 'Comeback Tour', 'One Last Bell', 'Vintage', 'Retired Twice', 'Sixth Comeback', 'Sepia',
      'Ninety-Five Percent Legend', 'Ooh La La', 'Je Ne Regrette Rien', 'Sacré Bleu', 'Plus Ça Change', 'Old Flame'],
    first: ['Gaston', 'Mireille', 'Lucien', 'Odette', 'Achille', 'Josette', 'Honoré', 'Ginette', 'Raymond', 'Solange',
      'Fernand', 'Huguette', 'Aristide', 'Colette', 'Jules', 'Simone'],
    epithets: ['the Pride of Saint Orisonne', 'the Last of the Old School', 'Who Remembers Eighty-Six', 'the Old Master',
      'Who Was There in Eighty-Six', 'the Retired (Twice)', 'the Sepia Slugger', 'Still Got It', 'the Faded Legend'],
  },
};

// ------------------------------------------------------------ a second helping

// More of every fixed list (the author, 7 Dec 2026: careers can run for decades in
// game, and a fixed name, once used, is gone for good).
FN_WHOLE.push('Mind Out', 'Oi Oi', 'Do One', 'Leg It', 'Pack It In', 'Get In', 'Not Again', 'Here We Go',
  'Oh Dear', 'Ooh Err', 'Bit Much', 'Bad Idea', 'Big Mistake', 'Honest Mistake', 'Fair Cop', 'No Biggie',
  'Whatever', 'Who Asked', 'Not Bothered', 'Bin Bag', 'Soggy Chips', 'Cold Chips', 'Chip Fat', 'Fish Breath',
  'Garlic Breath', 'Morning Breath', 'Dog Breath', 'Sock Drawer', 'Lint', 'Fluff', 'Crumbs', 'Mystery Meat',
  'Meat Raffle', 'Tombola', 'Booby Prize', 'Wooden Spoon', 'Runner Up', 'Also Ran', 'Non Starter', 'Late Entry',
  'Walkover', 'Wild Card', 'Dark Horse', 'Photo Finish', 'Stewards Enquiry', 'Sore Loser', 'Good Sport',
  'Spoilsport', 'Party Pooper', 'Wet Blanket', 'Damp Towel', 'Towel Flick', 'Wedgie', 'Noogie', 'Dead Arm',
  'Dead Leg', 'Wet Willy', 'Knuckle Sandwich', 'Fat Lip', 'Black Eye', 'Shiner', 'Bloody Nose', 'Thick Ear',
  'Bad Haircut', 'Comb Over', 'Mullet', 'Perm', 'Bowl Cut', 'Tash', 'Mutton Chops', 'Unibrow', 'Earwig',
  'Nosey Parker', 'Busybody', 'Loose Lips', 'Big Mouth', 'Motor Mouth', 'Gob On A Stick', 'Fire Alarm',
  'Smoke Alarm', 'Car Alarm', 'Snooze Button', 'Lie In', 'Duvet Day', 'Sick Note', 'Doctor\'s Note',
  'Pulled A Sickie', 'Tea Break', 'Lunch Break', 'Clocked Off', 'Overtime', 'Double Time',
  'Night Shift', 'Graveyard Shift', 'Back Shift', 'Payday', 'Skint Again', 'Overdrawn', 'Final Demand',
  'Red Letter', 'Bailiffs', 'Pawn Shop', 'Car Boot', 'Jumble Sale', 'Bric-A-Brac', 'Charity Shop', 'Hand Me Down',
  'Odd Job', 'Handyman', 'Cowboy Builder', 'Bodge Job', 'Gaffer Tape', 'Cable Tie', 'Blu Tack', 'Elbow Grease',
  'Spit And Polish', 'Spick And Span', 'Rough And Ready', 'Hit And Miss', 'Touch And Go', 'Neck And Neck',
  'Cheek By Jowl', 'Rag And Bone', 'Fish And Chips', 'Pie And Mash', 'Liquor', 'Wet Weekend', 'Bank Holiday',
  'Boxing Day', 'Pancake Day', 'Bonfire Night', 'Damp Firework', 'Sparkler', 'Catherine Wheel', 'Banger',
  'Penny Banger', 'Stink Bomb', 'Whoopee Cushion', 'Joke Shop', 'Itching Powder', 'Rubber Chicken', 'Pea Shooter',
  'Catapult', 'Conker', 'Bogey Flicker', 'Nit Comb', 'Head Lice', 'Plaster', 'Scab Picker', 'Bunion Pad',
  'Corn Plaster', 'Bad Back', 'Dodgy Knee', 'Gammy Leg', 'Funny Turn', 'Bit Of A Do', 'Knees Up', 'Do\'s And Don\'ts');

FN_SPECIES.shrimp.puns.push('Prawnstar', 'Shrimpzilla', 'Krill Shot', 'Krillzone', 'Shrimp Wreck', 'Prawn Dirty',
  'Prawn Ready', 'Shrimpageddon', 'Prawnado', 'Shrimpnado', 'Prawnage', 'Prawn Thrower', 'Krillin\' Time',
  'Krill Or Be Krilled', 'Prawn Daddy', 'Shrimp Limp', 'Prawn Yawn', 'Shrimpy Dimpy', 'Krill Pill', 'Prawn Lawn',
  'Shrimp Blimp', 'Krill Thrill', 'Prawn Brawn', 'Shrimp Chomp', 'Prawn Bomb', 'Krill Spill', 'Prawn Toast',
  'Sesame Toast', 'Prawn Balls', 'Shrimp Fried Rice', 'Shell On', 'Heads On', 'Deveined', 'Butterflied', 'Tail On',
  'Peel And Eat', 'Pink Gin', 'Tiger Tiger', 'Pink Lightning', 'Pink Thunder', 'Krill Daddy', 'Krill Street',
  'Krill Collector', 'Krillosopher', 'Shrimpressive', 'Shrimpeccable', 'Prawnderous', 'Prawnful', 'Die Prawn Hard',
  'Prawn Wick', 'Shrimp Dynasty', 'Little Big Prawn', 'Small Mercies', 'Nano', 'Wee Bastard', 'Shortarse',
  'Knee High', 'Ankle Biter', 'Tiddlywink', 'Pocket Change', 'Fun Size', 'Snack Size', 'Starter', 'Amuse-Bouche',
  'Canapé', 'Side Order', 'Party Platter', 'Buffet', 'Prawn Ring', 'Seafood Medley', 'Bite Me', 'Twitchy',
  'Feelers Out', 'Antenna Up', 'Flick Knife', 'Back Flip', 'Tail Flick', 'Mini Me', 'Pint Pot',
  'Shrimp Tank', 'Prawn Dawn', 'Krill Kid', 'Prawn Spawn', 'Krill Will', 'Shrimpin\' Jack',
  'Prawn Yesterday', 'Krill Ya', 'Prawnzo', 'Prawncey', 'Shrimpo', 'Krillo', 'Shrimpy McShrimp');
FN_SPECIES.crayfish.puns.push('Mudbug Mayhem', 'Craybo', 'Crayzee', 'Craycraft', 'Craywolf', 'Crayskull', 'Cray Dawn',
  'Cray Bae', 'Cray Area', 'Cray Matter', 'Crawl Star', 'Crawlzilla', 'Crawlossal', 'Crawl Or Nothing', 'Crawl Call',
  'Last Crawl', 'Crawl Time', 'Craw Power', 'Craw Deal', 'Craw Nerve', 'Craw Hide', 'Craw Meat', 'Craw Sienna',
  'Mudbug Mike', 'Mudbug Mama', 'Mudbug Mojo', 'Bug Out', 'Big Bug', 'Bug Juice', 'Swamp Thing', 'Swamp Fox',
  'Ditch Pig', 'Ditch Rat', 'Ditch Doctor', 'Drain Gang', 'Drain Brain', 'Culvert Kid', 'Gutter Ball',
  'Gutter Punk', 'Creek Show', 'Creek Geek', 'Pond Life', 'Bog Standard', 'Bog Roll', 'Bog Monster', 'Mud Lark',
  'Mud Flap', 'Mud Bath', 'Mud Muncher', 'Muddy Buddy', 'Mud Guts', 'Silt Stalker', 'Puddle Jumper', 'Bucket Head',
  'Bucket Boy', 'Pail Rider', 'Yabby Days', 'Yabby Road', 'Yabby Talk', 'Yabbyrinth', 'Yabby Joe', 'Burrow Me',
  'Chimney Pot', 'Chimney Stack', 'Pincer Movement', 'Crayfish Party', 'Boil Day', 'Suck The Heads',
  'Pinch The Tail', 'Tail Meat', 'Freshwater Fury', 'Riverbed Rex', 'Backwater Betty', 'Crawl Bore', 'Cray Z',
  'Crayzilla', 'Crayday Night', 'Cray Of Sunshine', 'Craytime', 'Crawlbert', 'Mudbuggy', 'Creepy Cray',
  'Mud Monk', 'Ditch Pitch', 'Cray Day', 'Crawdad Cadillac', 'Pond Scum', 'Bottom Dweller', 'Silty Kitty',
  'Mud Pupper', 'Drainbow', 'Puddle Muddle', 'Crawl Nighter');
FN_SPECIES.lobster.puns.push('Lobsterious', 'Lobstein', 'Lob Marley', 'Lobsta La Vista', 'Clawdzilla', 'Claw Dog',
  'Clawbot', 'Clawsome Sauce', 'Clawful Lot', 'Claws Encounter', 'Claw Patrol', 'Clawdius Maximus', 'Clawtilda',
  'Clawsette', 'Claw-Claw', 'Claw Story', 'Claw Hammer', 'Claw Machine', 'Claw Back', 'Claws Up', 'Big Claws',
  'Lobster Pot', 'Pot Belly', 'Pot Head', 'Pot Roast', 'Boil Over', 'Rolling Boil', 'Simmer Down', 'Bain-Marie',
  'Lob Bomb', 'Lob Shot', 'Lob Wedge', 'Lob Gobbler', 'Lob Squad', 'Lob Rocker', 'Bisquit', 'Thermidork',
  'Newburg Nightmare', 'Lobster Lord', 'Red Baron', 'Red Mist', 'Seeing Red', 'Red Hot', 'Big Red Button',
  'Code Red', 'Scarlet Fever', 'Crimson Tide', 'Rock Bottom', 'Rock Solid', 'Hard Shell', 'Shell Shock',
  'Shellebrity', 'Shellfish Git', 'Shelly Belly', 'Expensive Taste', 'Silver Service', 'Fine Dining', 'Black Tie',
  'Market Value', 'Price On Request', 'À La Carte', 'Chef\'s Special', 'Finger Bowl', 'Corkage', 'Service Charge',
  'Tip Included', 'Hundred Years Old', 'Old Shell', 'Ancient Claw', 'Kelp Me', 'Buoy Racer', 'Creel Deal',
  'Creel Life', 'Keep It Creel', 'Trap Lord', 'Pincer Pete', 'Lob Father', 'Clawdia',
  'Clawrence', 'Clawford', 'Clawson', 'Lobbo', 'Lobsterado', 'Big Lobsky', 'Claws Me', 'Clawful', 'Lob Thug',
  'Butter Fingers', 'Butter Up', 'Lemon Squeeze', 'Bib Up', 'Crack Me Open', 'Hot Tub', 'Jacuzzi', 'Sauna Time');

const FN_MORE_TOWN = {
  'Gullmarch': ['Tek It', 'Reet Mardy', 'Gerroff', 'Shurrup', 'Gizza Pie', 'Nowt On', 'Chuffin\' Eck', 'Ey Up Duck',
    'Mushy Pete', 'Big Kath', 'Our Wayne', 'Mucky Mavis', 'Dock Rat', 'Rough Stan', 'Coal Hole', 'Ferret Legger',
    'Pigeon Pete', 'Mill Rat', 'Cobble Knocker', 'Barm Cake', 'Gravy Lass', 'Sod Off', 'Soft Lad', 'Hard Lad',
    'Proper Grim', 'Brass Neck', 'Tight As Owt', 'Whippet Wayne', 'Black Pud', 'Northern Grit', 'Nesh Kev', 'Our Bev'],
  'Bayou Black': ['Cher Bébé', 'Ça C\'est Bon', 'Mais Non', 'Cooyon', 'Bébé Gator', 'Big Boudin', 'Roux Daddy',
    'Gumbo Pot', 'Swamp Pop', 'Hot Link', 'Fat Tuesday', 'Beignet Boy', 'Chank-A-Chank', 'Cajun Kick', 'Boil Boss',
    'Spicy Ti-Jean', 'Pirogue Pete', 'Levee Lou', 'Cypress Knee', 'Gator Belly', 'Hot Pot', 'Boudin Ball',
    'Skeeter Hawk', 'Dirty Roux', 'Pepper Pot', 'Make Groceries', 'Save Me A Plate', 'Bon Temps', 'Mamère\'s Pot',
    'Nutria Ned', 'Cracklin\' Bag', 'Zydeco Zeke'],
  'Iskar': ['Gob Shite', 'Pogo', 'Anarchy', 'Mosh Lord', 'Grimm Reaper', 'Leather Lung', 'Spike Pit', 'Noise Floor',
    'Riot Shield', 'Black Lung', 'Bleed Out', 'Bone Saw', 'Rust Bucket', 'Scab Lord', 'Gutter Rat', 'Iron Lung',
    'Grind Lord', 'Static Head', 'Fuzz Box', 'Cheap Lager', 'Torn Jeans', 'Dog Collar', 'Studded Belt', 'Bad Moon',
    'Thrash Can', 'Krill Em All', 'Master Of Molts', 'Shellbound', 'Ride The Brine', 'Doom Tank', 'Vile Pete', 'Hex Rat'],
  'Bell Sound': ['Bass Bin', 'Sub Dropper', 'Rinse Out', 'Big Rewind', 'Hands Up', 'Gun Fingers', 'Skank Tank',
    'Rave Cave', 'Lazer Face', 'Strobe Lord', 'Smoke Signal', 'Wheel Up', 'Riddim Kid', 'Dub Siren', 'Junglist',
    'Garage Days', 'Two Deck', 'Bass Weight', 'Big Riddim', 'Vinyl Junkie', 'Needle Drop', 'Speaker Box',
    'Echo Chamber', 'Reverb Reg', 'Bleep Bloop', 'Last Tube', 'Free Party', 'Warehouse', 'Morning Light', 'MC Molt',
    'DJ Pincer', 'Selector Sal'],
  'Longacre': ['Gerr Orf', 'Oi You', 'Muck Truck', 'Hay Wire', 'Turnip Head', 'Swede Dreams', 'Mangold Wurzel',
    'Big Jethro', 'Farmer Giles', 'Ploughboy', 'Haystacks', 'Bullock', 'Prize Bull', 'Muddy Maud', 'Tractor Boy',
    'Udder Nonsense', 'Cowpoke', 'Sheep Dip', 'Pig Pen', 'Field Day', 'Harvest Moon', 'Cider Seth', 'Barn Dance',
    'Byre Fire', 'Hedge Monkey', 'Clod Hopper', 'Cattle Grid', 'Dung Ho', 'Big Amos', 'Silage Sid', 'Hay Day', 'Ewe What'],
  'Orra Lakes': ['The Vig', 'Fat Sal', 'Big Lou', 'Mister Envelope', 'Juice Man', 'The Skim', 'Odds On', 'Even Money',
    'Long Odds', 'Bookmaker', 'Inside Job', 'Clean Hands', 'Dirty Money', 'No Receipts', 'Cash Machine', 'The Muscle',
    'Kneecapper', 'Wise Guy', 'Made Man', 'Silent Partner', 'The Cleaner', 'Laundry Day', 'Back Room', 'Card Shark',
    'Loaded Dice', 'Snake Eyes', 'Rigged', 'Lucky Seven', 'House Edge', 'Cooked Books', 'Hush Money', 'Shakedown'],
  'Old Keep': ['Tut Tut', 'Good Heavens', 'Ghastly', 'Frightful Bore', 'Sir Pinch', 'Dame Gout', 'Lord Silt',
    'Old Codger', 'Pomp', 'Hear Hear', 'Quite', 'Rather', 'Steady On', 'Bally Nuisance', 'Tally Ho', 'Stiff Upper Lip',
    'Brandy Snap', 'Monocle Pop', 'Musty', 'Moth Eaten', 'Last Will', 'Codicil', 'Peerage', 'Heirloom',
    'Ermine Collar', 'Gentry', 'Landed', 'Baron Gout', 'Old Portcullis', 'Grace And Favour', 'Snuff Box', 'Footstool'],
  'Altair': ['Rah Rah', 'Yah', 'Hoorah', 'Toff', 'Chinless', 'Posh Nosh', 'Bolly', 'Champers', 'Daddy\'s Boat',
    'Ski Bum', 'Polo Pony', 'Regatta Rupert', 'Spoiled Rotten', 'Silver Spoon', 'Prep School', 'Tuck Box',
    'Fives Court', 'Matron Said', 'Boater Hat', 'Blazer', 'Signet Ring', 'Family Seat', 'Gap Year', 'Totes',
    'Lashings', 'Tarquin\'s Yacht', 'Spinnaker Hugo', 'Marina Monty', 'Croquet Lawn', 'Loafer', 'Gilet Gang', 'Lord Pimms'],
  'Blue Sky Coast': ['Brah', 'Dude', 'Swole Mate', 'Gym Rat', 'Big Gains', 'Pump It', 'Sun\'s Out', 'Guns Out',
    'Bulk Mode', 'Shred Head', 'Rep It Out', 'Last Set', 'One More Rep', 'Spring Break', 'Keg Party', 'Chug',
    'Chug Chug', 'Hydrate', 'Protein Shake', 'Tan Lines', 'Six Pack', 'Lats Out', 'Delt Dealer', 'Bench Press',
    'Max Out', 'Bro Split', 'Sigma Grind', 'Big Back', 'Gainz', 'Brodie', 'Flex Friday', 'Pec Deck'],
  'Myrcene Heights': ['Peace Out', 'Om', 'Groovy', 'Vibe Check', 'Mellow Out', 'Cosmic Dave', 'Earth Mother',
    'Dream Catcher', 'Sun Salute', 'Lotus', 'Bean Sprout', 'Tofu Tim', 'Kale', 'Wheatgrass', 'Sprout', 'Carob',
    'Daisy Chain', 'Flower Power', 'Bong Water', 'Hot Box', 'Whale Song', 'Aura', 'Good Karma', 'Bad Karma', 'Zen',
    'Unbothered', 'Far Out Dave', 'Lentil Soup', 'Moon Child', 'Sage Burner', 'Tie-Dye Tim', 'Barefoot'],
  'Willis Hollows': ['Q.E.D.', 'Ergo', 'Sic', 'Viz', 'N.B.', 'Passim', 'Supra', 'Infra', 'Addendum', 'Draft Nine',
    'Final Final', 'Abstract Only', 'Paywalled', 'Preprint', 'H-Index', 'Impact Factor', 'Methodology', 'Hypothesis',
    'Outlier', 'P-Value', 'Margin Of Error', 'Dr Ibid', 'Prof Errata', 'The Viva', 'Second Marker', 'Exam Board',
    'Tenured', 'Adjunct', 'Footnote Six', 'Dean\'s List', 'Corduroy', 'Reading Week'],
  'Saint Orisonne': ['Vieux Jean', 'Papa Legend', 'Le Comeback', 'La Gloire', 'Mon Dieu', 'Oh Là Là', 'Voilà', 'Bof',
    'Tant Pis', 'Allez', 'Encore', 'Bis', 'Déjà Vu', 'Fin De Siècle', 'Belle Époque', 'Last Waltz', 'Sepia Kid',
    'Old Gloves', 'Golden Days', 'Glory Days', 'The Old Days', 'Grand Papa', 'Mama Bisque', 'Le Vieux', 'Nostalgia',
    'Remember When', 'Moustache Pete', 'Kid Pastis', 'Papa Pétanque', 'Gramophone', 'Last Encore', 'Old Bistro'],
};
for (const t of Object.keys(FN_MORE_TOWN)) FN_TOWNS[t].whole.push(...FN_MORE_TOWN[t]);

// ------------------------------------------------------------ the wild stuff

// Gory, wild and weird (the author, 7 Dec 2026: "we absolutely need gory and wild and
// weird"). The line is the one in the header: nothing aimed at a race, a religion, a
// sexuality or any group, no slurs, nothing sexual with minors, no bestiality, no real
// living people or brands. Everything else is in.
FN_WHOLE.push('Pink Mist', 'Fag Break', 'Swamp Donkey', 'Two Fat Ladies', 'Pudding Club', 'Spit Or Swallow',
  'Nail Bomb', 'Speed Freak', 'Feral Child', 'Gut Spill', 'Entrails', 'Offal', 'Blood Bucket', 'Splatter',
  'Bone Bag', 'Eyeball Soup', 'Skin Suit', 'Meat Hook', 'Abattoir', 'Gibbet', 'Cleaver', 'The Mincer',
  'Chum Bucket', 'Chum', 'Bait Bucket', 'Gutted Alive', 'Head Popper', 'Leg Snapper', 'Antenna Puller',
  'Shell Shredder', 'Knuckle Dust', 'Teeth On The Floor', 'Tooth Collector', 'Spare Ribs', 'Gristle Grinder',
  'Brain Soup', 'Marrow Sucker', 'Scalded', 'Flayed', 'Gravy Of Blood', 'Bloodbath', 'Crime Scene',
  'Body Bag', 'Shallow Grave', 'Chalk Outline', 'Coroner\'s Report', 'Dental Records', 'Next Of Kin',
  'Moist Uncle', 'The Wet Lad', 'Hollow Tooth', 'Damp Prophet', 'Mouth Full Of Pennies', 'Eats Sand',
  'Teeth In A Jar', 'Hums At Night', 'The Thing In The Drain', 'Uncle Fingers', 'Seventeen Eels', 'Soup Ghost',
  'Wet Hands', 'Licks Batteries', 'Smells Colours', 'Bath Of Beans', 'Too Many Teeth', 'No Eyebrows',
  'Born In A Bucket', 'Raised By Gulls', 'Owes The Sea', 'Drinks Bathwater', 'The Damp One', 'Sock Puppet',
  'Ventriloquist', 'Pickled Head', 'Jar Of Thumbs', 'Bag Of Knees', 'Nobody Knows', 'Has Been Dead Before');
FN_SPECIES.shrimp.puns.push('Prawn Hub', 'Shrimp Pimp', 'Prawn Porn', 'Prawncho Villa', 'Shrimp Gore',
  'Prawn Of The Dead II', 'Krill Room', 'Krillionth Victim', 'Prawn Slasher', 'Shrimpocalypse', 'Krill Spree', 'Krill Bill Pornstache');
FN_SPECIES.crayfish.puns.push('Crawl Of Gore', 'Cray Of Reckoning', 'Mudbug Massacre', 'Ditch Murderer',
  'Bog Body', 'Drowned In A Ditch', 'Crayvedigger', 'Crawl Bloody', 'Swamp Corpse', 'Mud Grave');
FN_SPECIES.lobster.puns.push('Clawrence Of Arabia', 'Clawsy Osbourne', 'Lobster Butcher', 'Claw Of Death II',
  'Boiled Alive Twice', 'The Screaming Pot', 'Pot Screamer', 'Claw Cleaver', 'Red Ruin', 'Butter Massacre');
FN_TOWNS['Iskar'].whole.push('Nail Bomb', 'Pink Mist', 'Speed Freak', 'Feral Child', 'Skull Fucker',
  'Gore Hound', 'Blood Pit', 'Gut Ripper', 'Corpse Paint', 'Grave Robber', 'Necro Prawn', 'Severed Antenna',
  'Bleeding Ears', 'Smashed Teeth', 'Rot Gut', 'Maggot');
FN_TOWNS['Old Keep'].whole.push('Bring Back Hanging', 'Flog Them All', 'The Gallows', 'Off With Its Head');
FN_TOWNS['Altair'].whole.push('Old Etonian', 'Henley Hugo', 'Fagging', 'Fag Master');
FN_TOWNS['Gullmarch'].whole.push('Fag Break', 'Swamp Donkey', 'Two Fat Ladies');
FN_TOWNS['Bayou Black'].whole.push('Swamp Donkey', 'Gator Gut', 'Skinned Alive', 'Bone Broth');

// ------------------------------------------------------------ stars of stage, screen and ring

// Puns on the famous, by species (the author, 7 Dec 2026: "Shrimpbrina Clampenter").
// A star's name may run longer than the usual short limit (FN_STAR_MAX).
FN_SPECIES.shrimp.stars = ['Shrimpbrina Clampenter', 'Krill Collins', 'Shrimp Shady', 'Krillye West', 'Shrimpin Bieber',
  'Prawnald Trump', 'Krill Clinton', 'Krill Gates', 'Krill Murray', 'Krilly Eilish', 'Prawn Legend', 'Shrimp Ross',
  'Bon Shrimpi', 'Taylor Swim', 'Prawn Lennon', 'Krill Ferrell', 'Tom Prawnks', 'Brine-ie Sanders', 'Krill Smith',
  'Dwayne The Prawn Johnson', 'Ed Shrimpan', 'Prawndele', 'Harry Shrimples', 'Shrimpton John', 'Krill Jagger',
  'David Prawie', 'Freddie Shrimpury', 'Dolly Prawnton', 'Shrimp Dogg', 'Krillian Mbappé', 'Prawnaldo',
  'Prawnsain Bolt', 'Gordon Prawnsay', 'David Shrimpenborough', 'Keanu Reefs', 'Ryan Shrimpling', 'Danny DeShrimpo',
  'Prawnyoncé', 'Krillianna', 'Lady Prawnga', 'Ariana Prawnde', 'Nicki Prawnaj', 'Shrimpbull', 'Prawst Malone',
  'Krim Kardashian', 'Shrimpkira', 'Bruno Prawns', 'Brine Pitt', 'Morgan Prawnman', 'Kevin Prawnbacon',
  'Tom Prawnland', 'Prawndro Pascal', 'Timothée Shrimplamet', 'Prawndaya', 'Shrimp-Z', 'Tiger Prawns',
  'Elvis Prawnsley', 'Krilliam Shatner', 'Prawn Connery', 'Shrimpson Pagliacci', 'Prawnie Wonder',
  'Krilly Idol', 'Shrimpy Hendrix', 'Krillie Holiday', 'Prawnie Spears', 'Scampi Cumberbatch', 'Krilliam Dafoe',
  'Shrimp Rock', 'Prawn Cena', 'Krilli Vanilli', 'Tina Prawner', 'Prawnie Sinatra', 'Shrimpy Ozbourne',
  'Prawnathan Ross', 'Krill Oddie', 'Prawn Lineker', 'Shrimpy Fallon', 'Krillary Duff', 'Shrimp Floyd Mayweather',
  'Prawnest Hemingway', 'Krilliam Shakespeare', 'Vincent Van Prawn', 'Prawnardo Da Vinci', 'Shrimpstein'];
FN_SPECIES.crayfish.stars = ['Cray Charles', 'Cray Romano', 'Cray Liotta', 'Crawdi B', 'Britney Shears', 'Cray Winstone',
  'Craylor Swift', 'Crayoncé', 'Cray Mysterio', 'Cray Parker Jr.', 'Lana Del Cray', 'Doja Cray', 'Cray-Z',
  'Cindy Crawfish', 'Joan Crawfish', 'Russell Crawe', 'Crawl Rudd', 'Mudonna', 'Prince Crawles', 'Crayg David',
  'Crayon Musk', 'Mud Bezos', 'Mark Muckerberg', 'Bear Crayls', 'Steve Crawin', 'Mud Damon', 'Nicolas Crage',
  'Hugh Crawkman', 'Johnny Crawsh', 'Crawlin Firth', 'Gwyneth Craltrow', 'Crayvid Beckham', 'Mud Rooney',
  'Serena Crawliams', 'Mike Crayson', 'Muddy Ali', 'Floyd Crayweather', 'Crayson Fury', 'Conor McCrawgor',
  'Rocky Bayou-boa', 'Crawdi Gras', 'Mudbug Marley', 'Muddy Waters', 'Crawl McCartney', 'Ringo Crawr',
  'Crayzy Ozzy', 'Bruce Springsteam', 'Crayon Jett', 'Mud Hendrix', 'Crawl Simon', 'Cray Davies',
  'Liam Gallacray', 'Noel Gallacray', 'Damon Albarcray', 'Cray Mears', 'Crawlie Chaplin', 'Crawdre 3000',
  'Kendrick Lamud', 'Crayk Drake', 'Crawlvin Harris', 'Mudsy Elliott', 'Crayden Smith', 'Cray Mortimer',
  'Crawlmon Cowell', 'Crayvid Walliams', 'Mud Ant And Dec', 'Crayme Oliver', 'Crawdon Ramsay', 'Cray Winehouse',
  'Crawlie Sheen', 'Mud Cruise', 'Crayanna Grande', 'Crawlin Powell', 'Mudlord Of The Rings', 'Crayth Vader',
  'Crawl Gibson', 'Mudsy Lohan', 'Crayson Statham', 'Crawlby Bryant'];
FN_SPECIES.lobster.stars = ['Clawd Van Damage', 'Clawdia Schiffer', 'Clawdia Winkleman', 'Lobby Williams', 'Lobert De Niro',
  'Lobert Downey Jr.', 'Lob Dylan', 'Clawlin Farrell', 'Hairy Clawter', 'Arnold Schwarzenclaw', 'Sylvester Clawlone',
  'Hulk Lobgan', 'Gordon Clamsay', 'Jamie Claw-liver', 'Nigella Lobson', 'Martha Stewpot', 'Prince Clawry',
  'King Clawles', 'Clawsy Osbourne', 'Elvis Lobsley', 'Chris Clawsworth', 'Leonardo DiClawprio', 'Meryl Creel',
  'Lionel Lobssi', 'LeLob James', 'Michael Clawdan', 'Okra Winfrey', 'Lobsterlena Gomez', 'Clawdi B',
  'Clawrence Fishburne', 'Samuel L. Lobster', 'Lob Hope', 'Claw Gibson', 'Lobsta Rhymes', 'Lob Zombie',
  'Clawrie Foster', 'Butter Bjork', 'Clawpak Shakur', 'Lob Mitchum', 'Pot Malone', 'Lobsta Franklin',
  'Lobster Marley', 'Clawsy Collins', 'Clawdette Colbert', 'Lob Schneider', 'Lobstar Wilde', 'Clawde Monet',
  'Lobblo Picasso', 'Salvador Claw-li', 'Wolfgang Amadeus Lobsart', 'Ludwig Van Lobthoven', 'Lobster Grohl',
  'Clawrt Cobain', 'Pinch Jagger', 'Thermidor Roosevelt', 'Lobrahim Lincoln', 'Napoleon Lobsterparte',
  'Clawleopatra', 'Genghis Clawn', 'Lobin Hood', 'Clawd Rains', 'Lob Lowe', 'Clawdia Cardinale',
  'Lobsterman Freeman', 'Clawn Connery', 'Pierce Lobsnan', 'Daniel Clawg', 'Lobbie Coltrane', 'Butter Cumberbatch',
  'Big Lobowski', 'Clawd Debussy', 'Lob Ross', 'Lobbie Nicks', 'Clawrol Vorderman', 'Lob Holness'];
FN_SPECIES.shrimp.puns.push('Krilling Fields', 'Shrimp Gore II', 'Prawn Of Terror', 'Krill Count');

// Brands, lightly boiled.
FN_WHOLE.push('Toilet Duck', 'Doom Bar', 'Scrumpy Jack', 'Old Bay', 'Tabasco', 'Gauloise', 'Twenty Woodbines',
  'Buckfast', 'Irn Brine', 'Fray Bentos', 'Monster Munch', 'Hula Hoops', 'Lynx Africa', 'Domestos', 'Pot Noodle',
  'Wotsit', 'Quaver', 'Marmite', 'Bovril', 'Babycham', 'Lambrini', 'Strongbow', 'Tennent\'s', 'Special Brew',
  'Frosty Jack', 'White Lightning', 'Greggs Bake', 'Vimto', 'Tango\'d', 'Lucozade', 'Ribena', 'Panda Pop',
  'Turkey Twizzler', 'Findus Crispy', 'Birds Eye', 'Fruit Shoot', 'Pot Of Pot Noodle', 'Lard Of Lurpak',
  'Calpol', 'Lemsip', 'Germolene', 'Savlon', 'Deep Heat', 'Vicks', 'Fisherman\'s Friend', 'Rennie', 'Gaviscon');
FN_SPECIES.shrimp.puns.push('Prawn Flakes', 'Krill Kat', 'McPrawn', 'Krillogg\'s', 'Shrimp Pringle', 'Prawnibo',
  'Krill Hoops', 'Prawn Cocktail Crisps', 'Shrimp Shake', 'Krill Bru');
FN_SPECIES.crayfish.puns.push('Cray Bentos', 'Crayvers', 'Buckfast Bucket', 'Mud Bru', 'Crayola Max', 'Mud Munch',
  'Crawl Shoot', 'Cray Bentos Pie');
FN_SPECIES.lobster.puns.push('Lobster Munch', 'Clawblerone', 'Lobzade', 'Strongclaw', 'Red Bullster', 'Clawmite',
  'Lobsta Artois', 'Clawpak Pie', 'Lurpak Lobster');

// Darker and weirder still.
FN_WHOLE.push('Mass Grave', 'Organ Harvest', 'Leaking Again', 'Bag Of Teeth', 'The Smell Upstairs', 'Wet Basement',
  'Kept In A Freezer', 'Found In A Lay-By', 'Body In The Canal', 'Spontaneous Combustion', 'Explosive Diarrhoea',
  'Projectile Vomit', 'Exploding Head', 'Melted Face', 'Ingrown Everything', 'Third Nipple',
  'Extra Toe', 'Teeth Like Pebbles', 'Skin Tag', 'Boil Lancer', 'Septic', 'Gangrene', 'Trench Foot', 'Scurvy',
  'Plague Pit', 'Leech Jar', 'Bloodletting', 'Barber Surgeon', 'Amputation', 'Stump', 'Peg Leg', 'Hook Hand',
  'Glass Eye', 'Wooden Teeth', 'Nose In A Box', 'Ear In A Drawer', 'Pickled Toe', 'Haunted Doll', 'Possessed',
  'Seance', 'Ouija', 'Ectoplasm', 'Poltergeist', 'The Vicar Saw Something', 'Sleep Paralysis', 'Night Terrors',
  'Wakes Up Screaming', 'Sleepwalker', 'Talks To Drains', 'Eats Hair', 'Collects Scabs', 'Wears Mum\'s Skin',
  'Basement Dweller', 'Lives In The Walls', 'Under The Floorboards', 'Hums In Cupboards', 'Taxidermy',
  'Stuffed Uncle', 'Funeral Crasher', 'Wake Drinker', 'Coffin Dodger', 'Embalming Fluid', 'Death Rattle',
  'Rigor Mortis', 'Cold Hands', 'Fresh Corpse', 'Grave Dirt', 'Bone Saw Barry', 'Meat Wagon', 'Slaughterhouse',
  'Mince Pie Of Doom', 'Black Pudding Blood', 'Haggis Bomb', 'Blood Sausage', 'Brawn', 'Head Cheese',
  'Tongue Sandwich', 'Pig Trotter', 'Sheep\'s Eyeball', 'Chitterlings', 'Lights And Liver', 'Kidney Stones',
  'Gall Stone', 'Bladder Infection', 'Piles', 'Thrush', 'Crabs', 'The Clap', 'Weeping Sore', 'Pus Bucket');

// ------------------------------------------------------------ the nursery

// Dead babies (the author, 7 Dec 2026: "bin baby is perfect and should be
// expanded upon, dead babies are fine.").
FN_WHOLE.push('Bin Baby', 'Skip Baby', 'Baby In A Blender', 'Microwave Baby', 'Baby Stew', 'Dead Baby Joke',
  'Nappy Bomb', 'Pram In The Canal', 'Cot Case', 'Swapped At Birth', 'Left On A Doorstep', 'Found In A Skip',
  'Dropped On Its Head', 'Dropped At Birth', 'Stork Dropped It', 'Stork Crash', 'Wrong Hospital', 'Return To Sender',
  'Lost Baby', 'Spare Baby', 'Second Best Baby', 'Baby Number Nine', 'Unwanted', 'Accident Baby', 'Oops Baby',
  'Bathwater', 'Out With The Bathwater', 'Babysitter\'s Nightmare', 'Pram Pusher', 'Pram Rage', 'Rusk',
  'Teething Ring', 'Gripe Water', 'Colic', 'Projectile Puke', 'Changing Mat', 'Baby Wipe', 'Nappy Rash',
  'Christening Cake', 'Baby Monitor', 'Night Feed', 'Sleep Training', 'Rock-A-Bye', 'Down Will Come Baby',
  'Bough Breaks', 'Cradle Robber', 'Bassinet', 'Pickled In A Jar', 'Baby In A Jar', 'Jar Of Babies', 'Formula',
  'Bottle Fed', 'Weaned Early', 'Eats Its Young', 'Ate Its Siblings', 'Egg Sucker', 'Spawn Eater', 'Brood Muncher',
  'Clutch Cracker', 'Roe Thief', 'Caviar Of Kin', 'Hatched Wrong', 'Runt Of The Brood', 'Last Of The Clutch',
  'Born Dead Came Back', 'Back From The Bin', 'Fished From The Drain', 'Washed Down The Sink', 'Flushed At Birth',
  'Sewer Baby', 'Drain Baby', 'Gutter Baby', 'Bucket Baby', 'Bag Of Babies', 'Baby Burger', 'Baby Nuggets',
  'Baby Gravy', 'Toddler Toast', 'Tot Soup', 'Infant Sausage', 'Mewling', 'Changeling', 'Foundling', 'Orphan Maker');
FN_SPECIES.shrimp.puns.push('Shrimp Gimp', 'Baby Shrimp Soup', 'Larva Lout',
  'Shrimp Foetus', 'Krill Kindergarten', 'Prawn In A Pram', 'Shrimp Cot', 'Baby Prawn Blender', 'Krill The Kids',
  'Prawn Again Dead Again', 'Shrimp Stork');
FN_SPECIES.crayfish.puns.push('Ditch Baby', 'Bog Baby', 'Mud Baby',
  'Crayfish Creche', 'Cray Cradle', 'Pond Baby', 'Bucket Of Babies');
FN_SPECIES.lobster.puns.push('Pot Baby', 'Boiled Baby', 'Lobster Larva',
  'Cradle Of Claws', 'Baby Thermidor', 'Bisque Of Babies', 'Lobster Nursery');
FN_TOWNS['Iskar'].whole.push('Dead Baby Disco', 'Baby Blender');
FN_TOWNS['Old Keep'].whole.push('Disgusted By Babies', 'Workhouse Orphan', 'Foundling Hospital');
FN_TOWNS['Altair'].whole.push('Spare Heir', 'Disinherited Baby');
FN_TOWNS['Gullmarch'].whole.push('Bin Baby', 'Our Bin Baby', 'Skip Kid');

// ------------------------------------------------------------ epithets

const FN_EPITHETS = ['the Basin Butcher', 'the Glass Breaker', 'the Undefeated (Twice)', 'the Gentleman Brawler',
  'the Sand Merchant', 'the Bubble Man', 'the Pickled Menace', 'the Bisque Avenger', 'the Tide Pool Terror',
  'the {W} Wonder', 'the Pride of {O}', 'Scourge of the Shallows', 'the Leaky Legend', 'the People\'s {S}',
  'the Damp Destroyer', 'the Wet Nightmare', 'Terror of the Tank', 'the Unlicensed', 'Who Smells Faintly of Vinegar',
  'the Moist Maniac', 'the Soggy Slugger', 'the Brine Bomber', 'King of the Rockpool', 'the Salt Mine',
  'the Clam Slammer', 'Who Was Asked to Leave', 'Who Has Been Barred', 'the Bin Lid', 'Banned From Three Aquariums',
  'the Uninsured', 'Who Owes Money', 'the Last One Standing (Eventually)', 'the Pride of the Undercard',
  'Undercard Royalty', 'the Overcooked', 'the Fully Licensed (Pending)', 'Who Was Promised a Rematch',
  'the Bucket Kicker', 'the Sauce Boss', 'Brined and Dangerous', 'the {O} Express', 'the Scourge of {O}',
  'the {S} Supreme', 'the Last {S} Standing', 'the {W} Wrecker', 'the {W} Champion of Somewhere', 'the Gravy Train',
  'Who Never Paid the Tab', 'the Tank\'s Worst Nightmare', 'the Unwashed', 'Who Has Been Warned', 'the Salt-Cured',
  'Fresh Off the Boat', 'the Dockside Dread', 'the Bilge Rat', 'Who Did the Thing', 'the Low Tide Legend',
  'Best Before Last Week', 'the Pong', 'Who Smells of Victory (and Fish)', 'the Brine Baron', 'the Shellshocker'];
// By the fighter's standout: the attribute or tendency it is best (or worst) at.
const FN_TRAIT = {
  power: ['the Hammer', 'the Wrecking Claw', 'Heavy Hands', 'the Sledge', 'the Demolition {S}',
    'the Pile Driver', 'the Bone Crusher', 'the Battering Ram', 'the Haymaker', 'the Kiln'],
  speed: ['the Blur', 'Quicksilver', 'the Flash of {O}', 'Greased Lightning', 'the Whippet',
    'the Express', 'Zoom', 'the Bullet', 'Already Gone', 'the Rocket {S}'],
  agility: ['the Eel', 'the Acrobat', 'Slippery When Wet', 'the Contortionist', 'the Bendy {S}',
    'the Pretzel', 'Rubber Legs', 'the Gymnast', 'the Ferret', 'the Weasel'],
  toughness: ['the Anvil', 'the Brick Outhouse', 'the Tank', 'Concrete', 'the Iron {S}',
    'the Wall', 'the Bunker', 'Armour Plate', 'the Fridge', 'the Breezeblock'],
  stamina: ['the Long Haul', 'the Marathon {S}', 'Who Never Tires', 'the Engine', 'Second Wind',
    'the Diesel', 'the Long Battery', 'Twelve Rounds', 'the Tortoise', 'Still Going'],
  grip: ['the Vice', 'Pliers', 'the Clamp', 'Sticky Claws', 'Who Does Not Let Go',
    'the Mole Grips', 'the Bulldog Clip', 'Superglue', 'the Limpet', 'the Handshake'],
  chin: ['the Granite Chin', 'Iron Jaw', 'Unbreakable', 'the Unbudgeable', 'Who Cannot Be Put Down',
    'the Bollard', 'Cast Iron', 'the Wobbly Man', 'the Lamppost', 'Who Barely Blinked'],
  heart: ['the Lionheart', 'Never Say Die', 'the Comeback {S}', 'All Heart', 'Who Should Have Stayed Down',
    'the Brave Little {S}', 'the Underdog', 'Bloody Minded', 'the Stubborn', 'Who Got Back Up'],
  glass: ['Glass Jaw', 'the Fragile', 'Handle With Care', 'the Porcelain {S}', 'Bless Him',
    'the Teacup', 'This Way Up', 'the Wafer', 'Bless', 'the Soufflé'],
  aggression: ['the Brawler', 'the Menace', 'Pure Violence', 'the Mad {S}', 'Who Starts Things',
    'the Hothead', 'Pub Car Park', 'the Wrecking Ball', 'Who Finishes Things Too', 'the Angry {S}'],
  grappling: ['the Strangler', 'the Bear Hug', 'the Grappling Hook', 'the Octopus', 'the Clinch',
    'the Python', 'the Cuddle', 'the Boa', 'the Pretzel Maker', 'Who Hugs Too Long'],
  showboat: ['the Showman', 'Look At Me', 'the Peacock', 'Hollywood', 'the Matinée Idol',
    'the Diva', 'Jazz Hands', 'the Main Event', 'the Ego', 'Who Waves to the Crowd'],
  aerial: ['the Flying {S}', 'the High Diver', 'Airmail', 'the Rocket', 'Sky High',
    'the Kite', 'the Cannonball', 'the Springboard', 'Frequent Flyer', 'the Trampoline'],
  patience: ['the Counter-Puncher', 'the Patient', 'the Waiting Game', 'the Assassin', 'Slow Burn',
    'the Sniper', 'the Chess Player', 'the Spider', 'the Undertaker', 'Who Has All Night'],
  recklessness: ['the Wild Card', 'Loose Cannon', 'No Brakes', 'the Lunatic', 'Hold My Beer',
    'Full Send', 'the Kamikaze', 'Health and Safety', 'Who Read No Warnings', 'the Liability'],
};

// Gory epithets by standout, too.
FN_TRAIT.power.push('the Meat Grinder', 'the Butcher', 'Who Leaves Pieces', 'the Skull Splitter');
FN_TRAIT.aggression.push('the Bloodbath', 'Who Bites', 'the Abattoir', 'Who Was Hosed Down After');
FN_TRAIT.grappling.push('the Neck Snapper', 'Who Pulls Legs Off', 'the Limb Collector');
FN_TRAIT.glass.push('the Pink Mist', 'Who Bleeds Easily', 'Mostly Bandage');
FN_TRAIT.recklessness.push('the Human Cannonball', 'Who Has Died Twice', 'the Organ Donor');
FN_EPITHETS.push('Who Ate Its Corner Man', 'the Gravedigger', 'Who Hums', 'the Wet One', 'Who Keeps Teeth',
  'Smells of Pennies', 'the Thing From the Drain', 'Who Was Found in a Bucket', 'the Unexplained');

FN_EPITHETS.push('Who Was Found in a Skip', 'the Bin Baby', 'Who Ate Its Brood', 'Dropped at Birth',
  'the Changeling', 'Who Came Back From the Bin', 'the Orphan Maker');
const FN_SPLABEL = { shrimp: 'Shrimp', crayfish: 'Crayfish', lobster: 'Lobster' };
const FN_CLASS = { shrimp: 'Thimbleweight', crayfish: 'Bucketweight', lobster: 'Cauldronweight' };

// The fighter's standout, as a key into FN_TRAIT (null if nothing stands out).
function fnStandout(attrs, tend, spTend) {
  let best = null, bv = 0.12;
  for (const k of Object.keys(FN_TRAIT)) {
    let v;
    if (k === 'glass') v = attrs.chin < 0.86 ? (1 - attrs.chin) * 1.4 : -1;
    else if (attrs[k] !== undefined) v = attrs[k] - 1;
    else if (tend && tend[k] !== undefined) v = (tend[k] - (spTend ? spTend[k] : 0.5)) * 0.9;
    else continue;
    if (v > bv) { bv = v; best = k; }
  }
  return best;
}

// Fighter names are short and punchy: most fit in FN_SHORT characters, and only the odd one
// (FN_LONG_CHANCE) runs to a proper mouthful. Epithets likewise.
const FN_SHORT = 18, FN_LONG = 32, FN_LONG_CHANCE = 0.04;
const FN_EPI_SHORT = 22, FN_EPI_LONG_CHANCE = 0.12;
const FN_STAR_MAX = 26; // a star's name may run long: "Shrimpbrina Clampenter"
const FN_NONE = { titles: [], words: [], whole: [], first: [], epithets: [] };
// What names each species: a name that calls a lobster "Gym Shrimp" is drawn again.
const FN_KIND = { shrimp: /shrimp|prawn|krill/i, crayfish: /cray|craw|mudbug|yabby/i, lobster: /lobst|langoustine|homard/i };

// species, fseed: the fighter. origin: home town. attrs, tend, spTend: for the epithet.
// taken(name): true if the Basin already has a fighter of that name; another name is then
// drawn from this same stream, so a clash never moves the fighter's seed or attributes.
export function makeName(species, fseed, origin, attrs = {}, tend = null, spTend = null, taken = null) {
  const r = new RNG(hash32('fighter-name-v4', species, fseed));
  const town = FN_TOWNS[origin] || FN_NONE;
  const sp = FN_SPECIES[species] || FN_SPECIES.shrimp;
  const foreign = Object.keys(FN_KIND).filter((k) => k !== species).map((k) => FN_KIND[k]);
  // The species comes first, so a lobster sounds like a lobster; the home town next, so a
  // town's fighters sound like it; the Basin's stock fills the rest.
  const mix = (local, wl, spec, ws, general) => {
    const x = r.next();
    if (spec.length && x < ws) return r.pick(spec);
    if (local.length && x < ws + wl) return r.pick(local);
    return r.pick(general);
  };
  const title = () => mix(town.titles, 0.35, sp.titles, 0.3, FN_TITLES);
  const word = (wl = 0.25, ws = 0.4) => mix(town.words, wl, sp.words, ws, FN_WORDS);
  const first = () => mix(town.first, 0.55, [], 0, FN_FIRST);
  const surname = () => {
    const s = word(0.2, 0.45);
    return r.chance(0.08) ? `${s}-${word(0.15, 0.3)}` : s;
  };
  const shape = () => {
    const roll = r.next();
    if (roll < 0.08) return r.pick(town.whole.length ? town.whole : FN_WHOLE);
    if (roll < 0.13) return r.pick(FN_WHOLE);
    if (roll < 0.25) return r.pick(sp.puns);
    if (roll < 0.31) return r.pick(sp.stars);
    if (roll < 0.42) {
      const t = title();
      return t.endsWith('-') ? `${t}${word(0.45, 0.3)}` : `${t} ${word()}`;
    }
    if (roll < 0.57) return `${first()} ${surname()}`;
    if (roll < 0.61) return `${first()} "${word(0.35, 0.3)}" ${surname()}`;
    if (roll < 0.65) return `The ${word(0.25, 0.45)}`;
    if (roll < 0.82) return `${r.chance(0.5) ? first() : word(0.3, 0.2)} the ${r.pick(sp.nouns)}`;
    return `${word()} ${r.pick(r.chance(0.4) ? sp.words : FN_WORDS)}`;
  };
  const limit = r.chance(FN_LONG_CHANCE) ? FN_LONG : FN_SHORT;
  // A name that repeats itself ("Gravy Gravy", Kev "Kev" Kev), names another species, or runs
  // past its length is drawn again.
  const bad = (n) => (n.length > limit && !(n.length <= FN_STAR_MAX && sp.stars.includes(n))) || foreign.some((re) => re.test(n)) || /^(\S+) \1$/.test(n) ||
    /^(\S+) "\1"/.test(n) || /"(\S+)" \1$/.test(n) || /^(\S+) the \1$/.test(n);
  const draw = () => {
    let n = shape();
    for (let k = 0; k < 10 && bad(n); k++) n = shape();
    if (bad(n)) { const short = sp.puns.filter((p) => p.length <= FN_SHORT); n = r.pick(short.length ? short : sp.puns); }
    // The odd dynasty.
    if ((!/ /.test(n) || r.chance(0.05)) && n.length <= 13) { if (r.chance(0.3)) n += r.pick([' Jr.', ' II', ' III', ' Sr.', ' IV']); }
    return n;
  };
  let name = draw();
  for (let k = 0; k < 40 && taken && taken(name); k++) name = draw();
  // Still taken after all that: the next of the line.
  if (taken && taken(name)) { const root = name; for (let i = 2; taken(name); i++) name = `${root} ${['', '', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][i] || i}`; }
  // Epithet: by standout most of the time, else the home town's, the species', or the Basin's.
  let epithet = null;
  if (r.chance(0.45)) {
    const so = fnStandout(attrs, tend, spTend);
    const elimit = r.chance(FN_EPI_LONG_CHANCE) ? 99 : FN_EPI_SHORT;
    const draw = () => {
      const e = r.next();
      let x;
      if (so && e < 0.5) x = r.pick(FN_TRAIT[so]);
      else if (town.epithets.length && e < 0.68) x = r.pick(town.epithets);
      else if (e < 0.84) x = r.pick(sp.epithets);
      else x = r.pick(FN_EPITHETS);
      return x.replace('{O}', origin).replace('{S}', FN_SPLABEL[species]).replace('{W}', FN_CLASS[species]);
    };
    epithet = draw();
    for (let k = 0; k < 4 && (epithet.length > elimit || foreign.some((re) => re.test(epithet))); k++) epithet = draw();
    if (epithet.length > elimit || foreign.some((re) => re.test(epithet))) epithet = null;
    else {
      // "Who Smells…" reads as a clause, the rest as a title.
      if (/^[a-z]/.test(epithet) === false && !/^(Who|Whose|of|PhD)/.test(epithet) && !/^the /.test(epithet)) epithet = `"${epithet}"`;
      // An epithet that repeats the name is dropped.
      const bare = (s) => s.replace(/"/g, '').toLowerCase();
      if (bare(epithet).includes(bare(name)) || bare(name).includes(bare(epithet).replace(/^the /, ''))) epithet = null;
    }
  }
  return { name, epithet };
}

export const FN_TOWN_NAMES = Object.keys(FN_TOWNS);
