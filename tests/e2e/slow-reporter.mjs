// PROBE: every step that took over 2 s, so a slow runner shows from a stuck page.
export default class {
  onStepEnd(test, result, step) {
    if (step.category === 'pw:api' && step.duration > 2000)
      console.log(
        `SLOW [${test.title.slice(0, 28)} #${test.repeatEachIndex}] ${step.duration}ms ${step.title} ${step.location?.file.split('/').pop()}:${step.location?.line}`,
      );
  }
}
