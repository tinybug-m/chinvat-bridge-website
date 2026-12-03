import { permanentRedirect } from "next/navigation";

/** The Windy Pup hero is the homepage now. */
export default function WindyPup() {
  permanentRedirect("/");
}
