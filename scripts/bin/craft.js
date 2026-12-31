#!/usr/bin/env node
import { run } from '../src/cli.js';
import { Failure } from '../src/failure.js';

const FOUND_SOMETHING = 1;
const COULD_NOT_LOOK = 2;

try {
  const { text, isRight } = await run(process.argv.slice(2));
  console.log(text);
  process.exitCode = isRight ? 0 : FOUND_SOMETHING;
} catch (failure) {
  console.error(failure instanceof Failure ? failure.message : failure);
  process.exitCode = COULD_NOT_LOOK;
}
