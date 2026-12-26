export type RoomKind = 'comms' | 'sketch' | 'control' | 'ethics';

/**
 * `mimic` must read as a natural prompt by itself: a tampered crew member sees it with no warning.
 * Answers to the two should overlap enough to argue about, without being interchangeable.
 */
export interface Prompt {
  id: string;
  room: RoomKind;
  crew: string;
  mimic: string;
  /** Control Room only. Both questions share these. */
  options?: string[];
}

export const ROOMS: Record<RoomKind, { name: string; blurb: string; seconds: number }> = {
  comms: { name: 'Comms', blurb: 'Write an answer', seconds: 60 },
  sketch: { name: 'Sketch Bay', blurb: 'Draw something', seconds: 75 },
  control: { name: 'Control Room', blurb: 'Pick an option', seconds: 35 },
  ethics: { name: 'Ethics Board', blurb: 'Agree or disagree', seconds: 35 },
};

export const SCALE = ['Strongly disagree', 'Disagree', 'Not sure', 'Agree', 'Strongly agree'];

type Pair = [crew: string, mimic: string];

const comms: Pair[] = [
  ["What's something you'd hate to find in your bed?", "What's something you'd hate to find in your soup?"],
  ["Name something you'd grab if your house was on fire.", "Name something you'd take on a long train ride."],
  ["What's a bad thing to say on a first date?", "What's a bad thing to say in a job interview?"],
  ['What do people do when they think nobody is watching?', 'What do people do when they are bored at work?'],
  ["What's something that gets better with age?", "What's something that gets better when it's expensive?"],
  ["Name something you'd never lend to a friend.", "Name something you'd never buy second-hand."],
  ["What's a terrible name for a baby?", "What's a terrible name for a dog?"],
  ["What's a good excuse for being late?", "What's a good excuse for leaving a party early?"],
  ["What's something you can't do quietly?", "What's something you can't do alone?"],
  ['What would you do first if you were invisible?', 'What would you do first if you won the lottery?'],
  ["What's the worst thing to step on barefoot?", "What's the worst thing to sit on?"],
  ['Name something people pretend to like.', 'Name something people pretend to understand.'],
  ["What's something you'd find in a grandparent's house?", "What's something you'd find in a museum?"],
  ['What makes a bad housemate?', 'What makes a bad neighbour?'],
  ["What's something you should never do in a lift?", "What's something you should never do in a library?"],
  ["What's the first thing you'd do after a week lost in the desert?", "What's the first thing you'd do after a long flight?"],
];

const sketch: Pair[] = [
  ['Draw something you would find at the beach.', 'Draw something you would take on holiday.'],
  ['Draw a scary animal.', 'Draw an animal from a zoo.'],
  ['Draw something that flies.', 'Draw something fast.'],
  ['Draw something you find in a kitchen.', 'Draw something sharp.'],
  ['Draw something round.', 'Draw something you can eat.'],
  ['Draw something you wear in winter.', 'Draw something you wear to a party.'],
  ['Draw something that lives underwater.', 'Draw something slimy.'],
  ['Draw something at a birthday party.', 'Draw something children love.'],
  ['Draw something with wheels.', 'Draw something with an engine.'],
  ['Draw something you see at night.', 'Draw something that glows.'],
  ['Draw something found in a hospital.', 'Draw something found in a laboratory.'],
  ['Draw something tall.', 'Draw something you can climb.'],
  ['Draw something in a garden.', 'Draw something green.'],
  ['Draw something noisy.', 'Draw something you plug in.'],
  ['Draw something a pirate would own.', 'Draw something very old.'],
  ['Draw something cold.', 'Draw something white.'],
];

const control: [...Pair, string[]][] = [
  ['Which would you least like to be trapped in a lift with?', 'Which would you least like to have as a pet?', ['A goose', 'A snake', 'A skunk', 'A monkey']],
  ['Which would be most useful on a desert island?', 'Which would be most useful on a camping trip?', ['A knife', 'A tarpaulin', 'A torch', 'A friend']],
  ['Which is the best way to spend a rainy day?', 'Which is the best way to spend a first date?', ['Watching films', 'Cooking', 'Playing games', 'Going for a walk']],
  ['Which superpower would cause the most trouble?', 'Which superpower would you most like to have?', ['Flying', 'Invisibility', 'Mind reading', 'Time travel']],
  ['Which would you give up for a year?', 'Which could you not manage a week without?', ['Music', 'Chocolate', 'Social media', 'Hot showers']],
  ['Which is the worst thing to forget?', 'Which is the easiest thing to forget?', ['A birthday', 'Your keys', "Someone's name", 'A password']],
  ['Which job would you be worst at?', 'Which job deserves the most respect?', ['Surgeon', 'Teacher', 'Chef', 'Firefighter']],
  ['Which would you eat for every meal?', 'Which would you serve at a wedding?', ['Pizza', 'Curry', 'Sushi', 'Roast dinner']],
  ['Which is the scariest?', 'Which is the most exciting?', ['Skydiving', 'Public speaking', 'Deep-sea diving', 'A haunted house']],
  ['Which is the most annoying sound?', 'Which sound would wake you up fastest?', ['A crying baby', 'A car alarm', 'A mosquito', 'A barking dog']],
  ['Which period of history would you visit?', 'Which period of history would you survive longest in?', ['Ancient Egypt', 'The Middle Ages', 'The 1920s', 'The Stone Age']],
  ['Which would make the best birthday present?', 'Which would you be most annoyed to lose?', ['Headphones', 'A good book', 'A nice coat', 'Concert tickets']],
  ['Which habit is the most disgusting?', 'Which habit is the hardest to break?', ['Biting your nails', 'Picking your nose', 'Chewing loudly', 'Leaving dishes in the sink']],
  ['Where would you hide from a zombie?', 'Where would you hide a present?', ['The attic', 'Under the bed', 'The car', 'The garden shed']],
  ['Which would you trust to keep a secret?', 'Which would you ask for life advice?', ['Your hairdresser', 'A bartender', 'A taxi driver', 'Your doctor']],
  ['Which would be worst to run out of?', 'Which do you think costs the most over a lifetime?', ['Toilet paper', 'Coffee', 'Phone battery', 'Clean socks']],
];

const ethics: Pair[] = [
  ["It's fine to read a partner's messages if you're worried.", "It's fine to read a child's messages if you're worried."],
  ["It's OK to lie to spare someone's feelings.", "It's OK to lie to get a day off work."],
  ['Pineapple belongs on pizza.', 'Ketchup belongs on pasta.'],
  ['You should always tell a friend their partner is cheating.', "You should always tell a friend you dislike their partner."],
  ["It's fine to take food from a colleague's lunch if you replace it.", "It's fine to take office supplies home."],
  ['Dogs are better than cats.', 'Dogs should be allowed in restaurants.'],
  ['Everyone should have to work in a shop or restaurant once.', 'Everyone should have to live abroad once.'],
  ["It's OK to give away a present you didn't like.", "It's OK to tell someone you didn't like their present."],
  ['I would survive a zombie apocalypse.', 'I would do well on a survival TV show.'],
  ['Finders keepers is a fair rule.', 'You should hand in any money you find.'],
  ['Phones should be banned at the dinner table.', 'Phones should be banned in cinemas.'],
  ["It's fine to recline your seat on a plane.", "It's fine to take your shoes off on a plane."],
  ['Aliens have already visited Earth.', 'There is life somewhere else in the universe.'],
  ['I would spend a year in space if asked.', 'I would spend a year alone for a million pounds.'],
  ['You can judge someone by their shoes.', 'You can judge someone by how they treat waiters.'],
  ['The customer is always right.', 'You should always leave a tip.'],
];

const build = (room: RoomKind, pairs: Pair[]): Prompt[] =>
  pairs.map(([crew, mimic], i) => ({ id: `${room}-${i + 1}`, room, crew, mimic }));

export const PROMPTS: Prompt[] = [
  ...build('comms', comms),
  ...build('sketch', sketch),
  ...control.map(([crew, mimic, options], i): Prompt => ({ id: `control-${i + 1}`, room: 'control', crew, mimic, options })),
  ...build('ethics', ethics),
];
