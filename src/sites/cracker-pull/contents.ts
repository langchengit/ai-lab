// What falls out of a cracker. Jokes are old cracker groaners, retold.
export const JOKES: [string, string][] = [
  ['What do you call a man who claps at Christmas?', 'Santa Applause.'],
  ['Why did the turkey join the band?', 'It had the drumsticks.'],
  ['What do snowmen eat for lunch?', 'Icebergers.'],
  ['What do you get if you cross a bell with a skunk?', 'Jingle smells.'],
  ['Why is it cold at Christmas?', 'Because it is in Decembrrr.'],
  ['What is a snowman\'s favourite breakfast?', 'Frosted flakes.'],
  ['What did the stamp say to the envelope?', 'Stick with me and we will go places.'],
  ['Who hides in the bakery at Christmas?', 'A mince spy.'],
  ['What do you call a cat on the beach at Christmas?', 'Sandy Claws.'],
  ['How do sheep say happy Christmas?', 'Fleece Navidad.'],
  ['What did one angel say to the other?', 'Halo there.'],
  ['What goes ho ho swoosh?', 'Santa in a revolving door.'],
  ['Why did the elf go to school?', 'To learn the elf-abet.'],
  ['What do you call an old snowman?', 'Water.'],
  ['What do reindeer hang on their trees?', 'Horn-aments.'],
  ['Why don\'t crabs give presents?', 'They are shellfish.'],
  ['What do you call a penguin in the desert?', 'Lost.'],
  ['What is the best present?', 'A broken drum. You can\'t beat it.'],
  ['What did the beaver say to the Christmas tree?', 'Nice gnawing you.'],
  ['What kind of motorbike does Santa ride?', 'A Holly Davidson.'],
  ['What do you call a deer with no eyes?', 'No idea.'],
  ['Why was the snowman looking through the carrots?', 'He was picking his nose.'],
  ['What does Santa do in his garden?', 'Hoe, hoe, hoe.'],
  ['What do you call a bunch of chess players bragging in a hotel lobby?', 'Chess nuts boasting in an open foyer.'],
  ['Why are Christmas trees bad at knitting?', 'They keep dropping their needles.'],
  ['What did the sea say to the beach?', 'Nothing. It just waved.'],
  ['How does a snowman get around?', 'By icicle.'],
  ['What do you call Santa\'s helpers?', 'Subordinate clauses.'],
  ['Why did the scarecrow win a prize?', 'He was outstanding in his field.'],
]

export const TOYS = ['fish', 'top', 'dice', 'tape', 'whistle', 'ring'] as const
export type Toy = (typeof TOYS)[number]
export const TOY_NAMES: Record<Toy, string> = {
  fish: 'A fortune-telling fish',
  top: 'A spinning top',
  dice: 'A pair of dice',
  tape: 'A tape measure, one metre long',
  whistle: 'A tin whistle with one note',
  ring: 'A plastic ring, size unknown',
}

// The reading chart printed on the back of a fortune fish's sleeve.
export const FISH: [string, string][] = [
  ['Moving head', 'Jealousy'],
  ['Moving tail', 'Indifference'],
  ['Moving head and tail', 'In love'],
  ['Curling sides', 'Fickle'],
  ['Turns over', 'False'],
  ['Motionless', 'Dead one'],
  ['Curls up entirely', 'Passionate'],
]

export const CROWNS = [0xc2410c, 0xd49a2a, 0x1f6f4a, 0x2856a3, 0xd95f76, 0xece8df]
export const CROWN_NAMES = ['red', 'yellow', 'green', 'blue', 'pink', 'white']
export const WRAPS = [0xb3261e, 0x1f6f4a, 0x1b2a4a, 0xc2410c, 0x6b4226]
