import { OmegaForm } from "@omega-effect/form"

const { errors } = new OmegaForm.Rejected({ errors: [{ path: "email", message: "Taken" }] })
if (errors[0]?.message !== "Taken") throw new Error("Rejected lost its errors")
