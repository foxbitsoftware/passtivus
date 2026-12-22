import { WordPool } from "./pool.ts";

/**
 * The canon list: hand-picked words from and about the show, no transcripts involved.
 * The groups only help people edit it; every word is equally likely.
 *
 * It holds exactly 512 words, so each one is worth exactly 9 bits. To change a word,
 * swap it for another. canon.test.ts checks the size, the letters, and that no two
 * words are a typo or a plural apart. It can't check these, so please do:
 * - no homophones ("rye" and "wry"), so a word you remember is a word you can spell
 * - no words with two common spellings ("donut" and "doughnut")
 * - nothing you wouldn't want to read aloud at work
 */
const WORDS = {
  family: `
    jerry george elaine kramer cosmo costanza benes estelle morty helen leo nana`,
  friendsAndFoes: `
    newman puddy bania peterman steinbrenner lippman wilhelm kruger susan mickey jackie chiles
    babu bookman davola whatley lloyd izzy mandelbaum klompus sidra lomez corky darren maestro
    kenny marla noreen rochelle joey enzo gino hernandez dimaggio tomei rusty farfel jimmy
    superman santa romanowski cheever latham larry griffin cartwright`,
  aliasesAndBusinesses: `
    vandelay varnsen pennypacker nostrand kramerica pendant pensky importer exporter latex
    playground moviefone bizarro putumayo`,
  coinages: `
    yada festivus giddyup shrinkage spongeworthy regifter manssiere moops schmoopie kavorka
    sidler loogie quone tbone antidentite manhands hipster doofus serenity insanity breathtaking
    spectacular domain master castle queen county jerk vault ensconced kibosh highfive soulmate
    opposite hello`,
  festivus: `
    aluminum tinsel grievance airing strength miracle wrestle holiday donation`,
  food: `
    pretzel muffin babka calzone bisque mulligatawny jambalaya chowder risotto paella twix bosco
    pez mint snapple yogurt nonfat eclair shrimp mackinaw mango plantain avocado cantaloupe
    salsa seltzer lobster tuna pastrami salami cashew peanut popcorn gyro papaya broccoli
    chicken bagel burger ketchup mustard fusilli macaroni beefareeno marble cinnamon chocolate
    jujyfruit ovaltine schnapps hennigan champagne merlot turkey butter cheese syrup sausage
    salad soup sandwich poppyseed grapefruit tomato flounder pesto cupcake cookie coffee latte
    decaf meatloaf lettuce cucumber meatball pickle pancake waffle lemonade vinegar nougat
    kasha`,
  clothes: `
    puffy pirate shirt urban sombrero goretex velvet suede cashmere sweater jacket sable toupee
    eyepatch cufflinks galoshes sneakers sweatpants tuxedo pajamas raincoat dreamcoat umbrella
    wallet cologne deodorant barber beard ponytail sideburns tweezer zipper button uniform
    cotton denim commando necktie binaca helmet corduroy`,
  apartment: `
    vacuum napkin sponge couch armoire statue doll telescope binoculars camcorder polaroid
    spatula payphone envelope glue toxic stamp label scrabble dictionary slicer strongbox
    peephole buzzer intercom fridge mattress lumbar alarm snooze bicycle bucket towel shower
    faucet blanket pillow lampshade doorknob radiator bathtub`,
  work: `
    architect biologist marine mammal goldfish blowhole titleist gymnast diplomat accountant
    comedian heckler microphone nightclub agent editor catalog exclamation intern mentor protege
    conductor baton understudy mannequin painter sculptor salesman mailman postal parcel zipcode
    mechanic farmer clown lawyer lawsuit verdict settlement samaritan judge caddy busboy
    waitress hostess valet chaperone masseuse surgeon dentist novocaine podiatrist chiropractor
    holistic healer astronaut president executive promotion unemployment detective plumber
    chauffeur cashier`,
  city: `
    suitcase monks diner booth bakery newsstand bookstore library overdue apartment landlord
    tenant sublet hallway elevator doorman subway token taxi limo garage parking pothole highway
    stadium yankee softball bowling karate locker sauna museum laundromat manhattan brooklyn
    penthouse hudson jersey hamptons scarsdale michigan florida condo vermont tuscany paris
    latvian island cabin beach ocean airport luggage runway flight kosher tourist himalaya burma
    ukraine`,
  plots: `
    contest wager bubble trivial atomic wedgie puppet frogger arcade quarter laser chess
    billiard piano recital opera pagliacci tenor cartoon doodle sketch triangle square rickshaw
    wheelchair scooter cadillac dealership wizard betrayal apology comeback package pledge
    witness parade marathon rooster pigeon squirrel monkey parrot bootleg scofflaw stakeout
    robbery reservation postponement engagement invitation wedding prenuptial foundation
    millennium summer frisbee roller coaster firestorm blimp hindenburg prognosis negative
    chunnel cupid desperado ribbon balm scalding cigar tobacco thinner tractor balloon jeopardy
    dingo dynamite submarine volcano ziggy`,
  nothing: `
    slippery nothing whisper mumble shove wink nap gossip nickname eyebrow nostril elbow
    shoulder sarcasm awkward neurotic etiquette birthday anniversary reunion rehearsal audience
    sitcom episode rerun network pilot finale`,
};

export const CANON = new WordPool(
  "canon",
  Object.values(WORDS).flatMap((group) => group.trim().split(/\s+/)),
);
