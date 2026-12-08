// Registers the game's texts in both languages when the module loads.
import { addTexts } from "../core/i18n";
import { de } from "./texts.de";
import { en } from "./texts.en";

addTexts(en, de);

export { en, de };
