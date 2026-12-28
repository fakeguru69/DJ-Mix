/** Booth notes. What the auto-DJ is supposed to obey, written the way a DJ would write it. */

export interface MixNote {
  id: string;
  title: string;
  /** One line: the situation this note is for */
  when: string;
  /** What has to be true or the move is not a mix */
  works: string[];
  /** When to leave it alone */
  skip: string[];
}

export interface NoteSection {
  id: string;
  title: string;
  lead: string;
  notes: MixNote[];
}

export const MIX_NOTE_SECTIONS: NoteSection[] = [
  {
    id: 'basic',
    title: 'The basic mix',
    lead: 'Every trick sits on this. If any of these fail, the move does not work, however clever it looks.',
    notes: [
      {
        id: 'tempo',
        title: 'Same tempo, same downbeat',
        when: 'Any time both songs are heard together',
        works: [
          'The two songs run at one speed. A working rule of thumb is about 4% either way. In studied mixes, 86% of songs were nudged less than 5%.',
          'The kicks land on the same 1. Matching the BPM and then starting half a beat late is still two songs, not one.',
          'This player has no key lock. Speeding a song also shifts its pitch, so a blend is refused past 6% (a true half-time or double-time is allowed).',
        ],
        skip: ['The tempos are further apart than that, including a reading that is really double-time. Cut on the 1. Playing one song at half speed to force the blend drops the vocal by an octave.'],
      },
      {
        id: 'phrase',
        title: 'Phrase on phrase',
        when: 'Choosing the bar to leave and the bar to enter',
        works: [
          'A bar is 4 beats. A phrase is 8 bars, 32 beats. Real mixes cluster on those boundaries.',
          'The new song starts at its first phrase, on a 1 that is also a 1 in the song leaving. It does not skip ahead to the chorus. The chorus is the hook, not an intro.',
          'A chorus over a verse is a clash even when the kicks are perfect. Intros, breaks and outros are where a blend belongs.',
        ],
        skip: ['The only “good” bar is in the middle of a vocal line. Wait for the next phrase, or cut on the 1 instead of blending through the lyric.'],
      },
      {
        id: 'one',
        title: 'One bass, one voice',
        when: 'The overlap itself',
        works: [
          'One kick and one bass. Across the swap the two low ends add up to one, not two, and the low end is summed to the middle so the kicks cannot cancel.',
          'Once the new song is up, the old one is gone inside a bar. It does not sit beside the new vocal for a phrase.',
          'One vocal or lead. Two bars of both singing is a failed mix. One bar can pass.',
          'Keys that can share a bar: the same key, the relative major or minor, or one step on the Camelot wheel. A long blend of clashing keys is just noise.',
        ],
        skip: ['Both hooks are the point of both songs. Shorten the overlap or cut. EQ cannot make two choruses into one.'],
      },
      {
        id: 'groove',
        title: 'Leave while the kick is still there',
        when: 'Picking the cue-out and the cue-in',
        works: [
          'The outgoing kick is still playing. The last fifth of a song is the fade, and a fade has nothing to hand over.',
          'The next song is already moving when it takes over. A quiet intro sounds like the music stopped.',
          'A drop counts only if the bass arrives, the energy lifts, and at least three phrases of the song are left after it. The last chorus is an ending, not a drop.',
        ],
        skip: ['The nice breakdown is the only quiet part. Do not start the next record there unless the technique is a build that the drop pays back immediately.'],
      },
    ],
  },
  {
    id: 'time',
    title: 'How long, and in what order',
    lead: 'The mix is the point of this player, so each song is a chapter, not the whole book.',
    notes: [
      {
        id: 'stay',
        title: 'Stay long enough to be heard',
        when: 'Auto length',
        works: [
          'Count phrases after the song has arrived, not minutes from the start. Peak: about 6 phrases. Build: 8. Warm-up and closing: 10.',
          'At 128 BPM that is roughly a minute and a half, two minutes, and two and a half.',
          'Shorter plays raise the energy faster. Longer plays let a room settle. Neither excuse is a reason to mix out of the outro.',
        ],
        skip: ['Leaving four bars after the drop. That is a cameo. The drop has to be danced to, or it was not worth landing on.'],
      },
      {
        id: 'set',
        title: 'The set is an arc',
        when: 'Ordering the playlist',
        works: [
          'Order the whole set, not the next song alone. A locally perfect neighbour can leave the rest of the night nowhere to go.',
          'Energy is a wave: warm-up, a rise, a peak about two thirds in, a breath, then a finish. A straight ramp upward has no room for the last record.',
          'Neighbours should be able to touch: same key or one step, and a small tempo change. A reading above 165 BPM is treated as double-time, not as a different song.',
          'The same artist does not play twice in a row unless there is nothing else.',
        ],
        skip: ['A big BPM jump just because the next file is next. Reorder so neighbours can actually touch, or accept a cut and do not pretend it was a blend.'],
      },
    ],
  },
  {
    id: 'moves',
    title: 'The moves',
    lead: 'The order is chosen by which pairs can be mixed well. Tempos have to lock, within 6%, or the songs are not put together. Same key or the relative key is preferred: that pair gets a filter, and only when the tempos are within 5% so the sweep stays in tune. A loop is used only when this song has a real drum phrase inside the first minute and the next song has a real drop, with the tempos within 4%. Anything else is a plain bass swap. A cut is only when no song in the playlist can follow this one.',
    notes: [
      {
        id: 'bass_swap',
        title: 'Bass swap',
        when: 'Tempos within 6%, keys compatible, both grooves still playing. The default club mix.',
        works: [
          'New song in with its bass cut, so only hats and mids sit on the old kick.',
          'On the phrase 1, old bass out and new bass in, inside one beat. Not a slow crossfade of the low end.',
          'The new melody does not sit at full level until that same 1. Before it, the old song still leads.',
        ],
        skip: ['The exit is a sung hook, or the kick has already thinned out. Swap from a groove, or do not swap.'],
      },
      {
        id: 'harmonic',
        title: 'Harmonic blend',
        when: 'The sounding keys are the same or the relative major/minor, and the tempo gap is within 4%.',
        works: [
          'The old melody leads until the phrase. The new melody is held down, then takes over on that 1, with the bass.',
          'It should feel like one song changing clothes, not two hooks fighting.',
        ],
        skip: ['The keys are merely “close” (±1 on the wheel). That can be a bass swap. It is not two melodies at once.'],
      },
      {
        id: 'filter',
        title: 'Filter blend',
        when: 'Same limits as a bass swap, when the mids are busy and a plain blend would clog.',
        works: [
          'The new song opens from dull to bright into the phrase. The old song thins after the bass has already moved.',
          'The bass still swaps on a 1. A filter is colour, not a second bassline.',
        ],
        skip: ['Using the filter to hide a key clash. It does not. Cut instead.'],
      },
      {
        id: 'echo',
        title: 'Echo handoff',
        when: 'The tempos or the keys cannot share a bar, or the styles should not sit together.',
        works: [
          'It is a cut, not a second song. Dry signal gone inside one beat.',
          'One hit is thrown, in time with the new tempo, and dies in about four beats. The new song is already full on the 1.',
        ],
        skip: ['The last thing on the record is a lyric you do not want repeated four times. Phrase-cut that one. Echo a stab or a kick, not a sentence.'],
      },
      {
        id: 'cut',
        title: 'Phrase cut',
        when: 'Nothing can overlap honestly: tempo, key, or a vocal that will not get out of the way.',
        works: [
          'Old song ends on its 1. New song starts on its 1. No overlap, no hole.',
          'Both of those 1s are still in the groove, not in a fade and not in a breakdown.',
        ],
        skip: ['You had a compatible pair and cut anyway. A cut is clean, but it is not a blend, and it does not build a room by itself.'],
      },
      {
        id: 'drop',
        title: 'Drop swap',
        when: 'Peak or build, and the next moment is a real drop: bass arrives, energy lifts, and the song continues.',
        works: [
          'The old groove stays until the last two beats. Bass leaves on the 1 as the new drop is already there.',
          'No long filter-out and no gap. The payoff is the record, not the effect.',
        ],
        skip: ['The “drop” is just the chorus near the end, or it is quieter than what is already playing. The build promised more than the record delivered.'],
      },
      {
        id: 'loop',
        title: 'Loop into the drop',
        when: 'A bar of drums, not a vocal, and a real drop to release into.',
        works: [
          'The loop is a drum bar. It shortens (a bar, then half) so the ear expects the 1.',
          'The drop lands on that 1, with its own bass. The loop was the question. The drop is the answer.',
        ],
        skip: ['The bar still has a vocal, or the next “drop” does not add bass. Looping a sung line just stutters the lyric.'],
      },
      {
        id: 'spiral',
        title: 'Spiral riser',
        when: 'A real drop is coming, and the groove can carry a short rise.',
        works: [
          'The riser covers the last two bars only. The kick stays. The delay throw tightens into the 1 and then stops.',
          'If you took the riser away, the drop would still be a drop.',
        ],
        skip: ['Riding the effect for the whole mix. That is a siren, not a transition.'],
      },
      {
        id: 'double',
        title: 'Double drop',
        when: 'Both drops are real, the keys are the same or relative, and the tempos are within 3%. Peak only.',
        works: [
          'They hit the same 1. One bass until that 1, then the new low end owns it.',
          'It is one impact, not two choruses stacked for eight bars.',
        ],
        skip: ['Almost the same key, or almost the same drop. Two hooks on top of each other is a mistake that happens to be loud.'],
      },
      {
        id: 'tease',
        title: 'Drop tease',
        when: 'Once in a set, at the peak, when the next drop is worth waiting for.',
        works: [
          'One bar of the next drop, back to the record that is playing, then the real drop a phrase later.',
          'The tease is a promise. The landing has to pay it.',
        ],
        skip: ['Using it twice. The second time the room has already heard the trick.'],
      },
      {
        id: 'brake',
        title: 'Brake, backspin, space',
        when: 'Almost never in Auto. They stop the beat on purpose.',
        works: [
          'Only when the tempos cannot blend and a drop answers the stop immediately, or when you picked the move yourself.',
          'They sit at the bottom of the list so a flowing handoff is chosen first.',
        ],
        skip: ['Using one to “add energy”. A stop is a hole. Energy comes back only if the next hit is bigger than what you killed.'],
      },
    ],
  },
];

export const MIX_NOTE_SOURCES: { name: string; detail: string }[] = [
  { name: 'Digital DJ Tips', detail: 'Beatmix needs tempo, downbeat and phrase. About ±4% is the practical tempo window. Mix on a section 1, from a beats section or into one, so two vocals are not the mix.' },
  { name: 'Kim, Nam, Lee, Lee, 2020', detail: 'In real DJ mixes, 86% of songs moved less than 5% in tempo, key changes were rare, and mix points clustered every 32 beats.' },
  { name: 'Vande Veire and De Bie, 2018', detail: 'Swap the bass quickly so only one low end is heard. Two or more bars of overlapping vocals count as a clash.' },
  { name: 'DJcity, Setflow, DJ Learn', detail: 'Bass swap on a phrase 1. Echo out when the tempos should not overlap: dry signal gone, a short throw, the new song already full. Drop swap only if the drop is the payoff.' },
  { name: 'Solberg and Dibben, 2019', detail: 'A build works by taking the bass away and giving it back. The drop, not the riser, is what the body answers.' },
];
