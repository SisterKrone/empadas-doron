export const preparations: readonly ['fried', 'frozen'] = ['fried', 'frozen'];

export type Preparation = (typeof preparations)[number];
