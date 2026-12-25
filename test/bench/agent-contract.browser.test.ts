import { BrowserHost } from "effect/ui/html"
import * as Manual from "../../bench/agent/manual.ts"
import * as OmegaAutoGen from "../../bench/agent/omega-autogen.ts"
import * as OmegaExplicit from "../../bench/agent/omega-explicit.ts"
import { runSupplierContractSuite } from "../../bench/agent/suite.ts"

runSupplierContractSuite(
  "OmegaForm AutoGen",
  (container) => BrowserHost.mountEffect(OmegaAutoGen.SupplierPage, {}, container)
)
runSupplierContractSuite(
  "OmegaForm explicit Input",
  (container) => BrowserHost.mountEffect(OmegaExplicit.SupplierPage, {}, container)
)
runSupplierContractSuite(
  "Manual Effect UI",
  (container) => BrowserHost.mountEffect(Manual.SupplierPage, {}, container)
)
