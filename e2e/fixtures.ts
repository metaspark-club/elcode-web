/** A small PNG that the API and the mocks accept as an image. */
export const thumbnailPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAAOUlEQVR4nGNYfPgkVRDDoDdoU5oj8WjoGvR0XzMaGhwGGdvbQNCQM0jT1h0ZkWQQskZ0g8hGw9ggAMyiQqe2cRP8AAAAAElFTkSuQmCC',
  'base64',
);

/** A different, valid 2 by 2 RGB PNG for replacement uploads. */
export const replacementPng: Buffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFElEQVR4nGP4z8DAAMIM////ZwAAHu8E/KPItPcAAAAASUVORK5CYII=',
  'base64',
);
