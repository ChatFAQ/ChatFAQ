import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

/** Preserve the original widget service's root URL while hosting its demo at /demo. */
export const load: PageServerLoad = ({ url }) => {
    redirect(307, `/demo${url.search}`);
};
