const CHANGES_ELEMENT = /^(?:map|flatMap|mapNotNull|associate|zip|group|chunked|windowed|entries|keys|values|reduce|fold)/;

/** The call whose lambda declares `name`, looking outwards from the use. */
export function lambdaOwner(index, { file, start }, name) {
  return index.lambdasIn(file)
    .filter((call) => call.start <= start && start < call.end && call.lambda.includes(name))
    .sort((a, b) => (a.end - a.start) - (b.end - b.start))[0] ?? null;
}

/** Steps that lead to the collection, or null when a step replaces its items. */
export function collectionSteps(chain) {
  const steps = chain.slice(0, -1);
  const replaced = chain.some((step) => step.call && CHANGES_ELEMENT.test(step.name)) || CHANGES_ELEMENT.test(chain.at(-1).name);

  return replaced && chain.length > 2 ? null : steps;
}
