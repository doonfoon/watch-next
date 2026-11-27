// Ready-made packs for people who don't know where to start (and for the shuffle button).
// Movies are [title, release year]; the year picks the right film when titles clash.

export interface SamplePack {
  name: string;
  blurb: string;
  movies: [string, string][];
}

export const SAMPLE_PACKS: SamplePack[] = [
  { name: "Heist night", blurb: "Crews, plans, double-crosses", movies: [["Heat", "1995"], ["Reservoir Dogs", "1992"], ["Ocean's Eleven", "2001"]] },
  { name: "Mind-benders", blurb: "Twisty, cerebral sci-fi", movies: [["Inception", "2010"], ["Memento", "2000"], ["Arrival", "2016"]] },
  { name: "Cozy Ghibli", blurb: "Soft, magical, warm", movies: [["Spirited Away", "2001"], ["My Neighbor Totoro", "1988"], ["Howl's Moving Castle", "2004"]] },
  { name: "Slow-burn dread", blurb: "Unease that builds", movies: [["The Shining", "1980"], ["Hereditary", "2018"], ["Get Out", "2017"]] },
  { name: "Pure adrenaline", blurb: "Relentless action", movies: [["Mad Max: Fury Road", "2015"], ["John Wick", "2014"], ["The Raid", "2011"]] },
  { name: "Late-night talkers", blurb: "Two people, one long night", movies: [["Before Sunrise", "1995"], ["Lost in Translation", "2003"], ["Her", "2013"]] },
  { name: "Lost in space", blurb: "Awe, silence, the void", movies: [["Interstellar", "2014"], ["2001: A Space Odyssey", "1968"], ["Gravity", "2013"]] },
  { name: "Whodunit", blurb: "Suspects in a room", movies: [["Knives Out", "2019"], ["Murder on the Orient Express", "1974"], ["Clue", "1985"]] },
  { name: "Comfort watch", blurb: "Warm, whimsical, kind", movies: [["Paddington 2", "2017"], ["The Grand Budapest Hotel", "2014"], ["Amélie", "2001"]] },
  { name: "Korean thrillers", blurb: "Sharp, dark, surprising", movies: [["Parasite", "2019"], ["Oldboy", "2003"], ["Memories of Murder", "2003"]] },
  { name: "Coming of age", blurb: "Growing up, messily", movies: [["Lady Bird", "2017"], ["Stand by Me", "1986"], ["The Breakfast Club", "1985"]] },
  { name: "Neon noir", blurb: "Night streets, cool loners", movies: [["Drive", "2011"], ["Blade Runner", "1982"], ["Nightcrawler", "2014"]] },
  { name: "Epic fantasy", blurb: "Quests and other worlds", movies: [["The Lord of the Rings: The Fellowship of the Ring", "2001"], ["Harry Potter and the Prisoner of Azkaban", "2004"], ["The Princess Bride", "1987"]] },
  { name: "Pixar tearjerkers", blurb: "Bring tissues", movies: [["Up", "2009"], ["Inside Out", "2015"], ["Coco", "2017"]] },
  { name: "Tricksters", blurb: "Cons, cons and more cons", movies: [["Catch Me If You Can", "2002"], ["The Sting", "1973"], ["The Prestige", "2006"]] },
  { name: "Cult comedies", blurb: "Endlessly quotable", movies: [["The Big Lebowski", "1998"], ["Office Space", "1999"], ["Hot Fuzz", "2007"]] },
  { name: "Dystopias", blurb: "Futures gone wrong", movies: [["Children of Men", "2006"], ["The Matrix", "1999"], ["Ex Machina", "2015"]] },
  { name: "War epics", blurb: "Mud, nerve and sacrifice", movies: [["Saving Private Ryan", "1998"], ["1917", "2019"], ["Dunkirk", "2017"]] },
  { name: "Music obsessions", blurb: "Talent, ambition, cost", movies: [["Whiplash", "2014"], ["La La Land", "2016"], ["A Star Is Born", "2018"]] },
  { name: "Modern westerns", blurb: "Dust, grit, moral rot", movies: [["No Country for Old Men", "2007"], ["True Grit", "2010"], ["Hell or High Water", "2016"]] },
  { name: "Scream night", blurb: "Scary, but fun", movies: [["Scream", "1996"], ["The Cabin in the Woods", "2012"], ["Ready or Not", "2019"]] },
  { name: "Rom-com classics", blurb: "Meet-cutes and banter", movies: [["When Harry Met Sally...", "1989"], ["Notting Hill", "1999"], ["Crazy Rich Asians", "2018"]] },
  { name: "Survival", blurb: "Alone against the odds", movies: [["The Martian", "2015"], ["Cast Away", "2000"], ["127 Hours", "2010"]] },
  { name: "Heroes, but deeper", blurb: "Capes with weight", movies: [["The Dark Knight", "2008"], ["Logan", "2017"], ["Spider-Man: Into the Spider-Verse", "2018"]] },
  { name: "Time loops", blurb: "Same day, again and again", movies: [["Groundhog Day", "1993"], ["Edge of Tomorrow", "2014"], ["Palm Springs", "2020"]] },
  { name: "Stop-motion magic", blurb: "Handmade and a little strange", movies: [["Coraline", "2009"], ["Fantastic Mr. Fox", "2009"], ["Kubo and the Two Strings", "2016"]] },
  { name: "Gangster sagas", blurb: "Family, loyalty, blood", movies: [["The Godfather", "1972"], ["Goodfellas", "1990"], ["The Departed", "2006"]] },
  { name: "Quirky families", blurb: "Odd, funny, tender", movies: [["The Royal Tenenbaums", "2001"], ["Little Miss Sunshine", "2006"], ["Moonrise Kingdom", "2012"]] },
  { name: "Psychological thrillers", blurb: "Who can you trust?", movies: [["Gone Girl", "2014"], ["Black Swan", "2010"], ["Prisoners", "2013"]] },
  { name: "Creature features", blurb: "Something's out there", movies: [["Jaws", "1975"], ["Alien", "1979"], ["Jurassic Park", "1993"]] },
  { name: "Sports underdogs", blurb: "Nobody believed in them", movies: [["Rocky", "1976"], ["Remember the Titans", "2000"], ["Moneyball", "2011"]] },
  { name: "Road trips", blurb: "Open road, loose ends", movies: [["Thelma & Louise", "1991"], ["Y Tu Mamá También", "2001"], ["Paper Moon", "1973"]] },
  { name: "Japanese classics", blurb: "Kurosawa, Ozu and friends", movies: [["Seven Samurai", "1954"], ["Rashomon", "1950"], ["Tokyo Story", "1953"]] },
  { name: "Teen comedies", blurb: "Awkward, loud, hilarious", movies: [["Superbad", "2007"], ["Mean Girls", "2004"], ["Booksmart", "2019"]] },
  { name: "End of the world", blurb: "How we face the end", movies: [["Melancholia", "2011"], ["Contagion", "2011"], ["Don't Look Up", "2021"]] },
  { name: "Spy games", blurb: "Gadgets, moles, betrayals", movies: [["Casino Royale", "2006"], ["Mission: Impossible - Fallout", "2018"], ["Tinker Tailor Soldier Spy", "2011"]] },
  { name: "French cinema", blurb: "Romance, wit, style", movies: [["The Intouchables", "2011"], ["Portrait of a Lady on Fire", "2019"], ["Breathless", "1960"]] },
  { name: "Revenge tales", blurb: "Served cold", movies: [["Gladiator", "2000"], ["Kill Bill: Vol. 1", "2003"], ["Promising Young Woman", "2020"]] },
  { name: "Big musicals", blurb: "Sing-along spectacle", movies: [["Singin' in the Rain", "1952"], ["Grease", "1978"], ["The Greatest Showman", "2017"]] },
  { name: "Robots with feelings", blurb: "Machines that want more", movies: [["WALL·E", "2008"], ["The Iron Giant", "1999"], ["Blade Runner 2049", "2017"]] },
];

/** A random pack, avoiding the one just shown. */
export function randomPack(exclude?: string): SamplePack {
  const pool = SAMPLE_PACKS.filter((p) => p.name !== exclude);
  return pool[Math.floor(Math.random() * pool.length)];
}
