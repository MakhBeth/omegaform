import { caseStory, type Meta, type StoryObj } from "@makhbeth/storybook-effect-ui"
import { Case } from "effect/ui/testing"
import "../../src/ui/omega-form.css"
import "./intro.css"
import * as invite from "./invite.ts"

const meta: Meta = { title: "OmegaForm/Intro", tags: ["!dev"] }

export default meta

const files = import.meta.glob<string>("./invite.ts", { query: "?raw", import: "default", eager: true })

const inviteStory = caseStory(Case.make(invite.InvitePage, { story: { layer: invite.SaveInvite.layer } }).story)

export const Invite: StoryObj = {
  ...inviteStory,
  parameters: {
    ...inviteStory.parameters,
    docs: {
      source: {
        code: files["./invite.ts"]?.replace("../../src/index.ts", "@omega-effect/form"),
        language: "ts"
      }
    }
  }
}
