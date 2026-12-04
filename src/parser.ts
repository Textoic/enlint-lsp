import artisan, {
  type FeatureWeights,
  type LexicalProps,
  type TrainedModel,
} from "@textoic/artisan";
import type { ParsedToken } from "@textoic/enlint/types";

export type Parser = (text: string) => ParsedToken[][];

export type DictionaryEntries = [string, LexicalProps][];

export type StoredWeights = TrainedModel | FeatureWeights;

export type ParserData = {
  dictionary: DictionaryEntries;
  weights?: StoredWeights;
};

export const createParser = ({ dictionary, weights }: ParserData): Parser => {
  const options = {
    dictionary: new Map(dictionary),
    weights,
  };
  return (text) => artisan(text, options);
};
