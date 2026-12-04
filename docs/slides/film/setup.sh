#!/bin/sh
# Stand up the cluster the film is recorded on, from nothing:
#   docs/slides/film/setup.sh <agentic-controller checkout>
#
# A local kind cluster with Agent Sandbox and Konveyor, the controller and the
# Lightspeed agent-java image built from that checkout (arm64 or amd64,
# whatever this machine is), the token proxy, the demo Gateway and Agent, and
# Coolstore in the Hub. Then run record.sh.
#
# Needs podman, kind, kubectl, helm, go, gh and ant (logged in), and
# GH_TOKEN_FILE: a fine-grained GitHub token with Contents read/write on
# $REPO only. The harness checks for push access before the agent starts, so
# the plan run cannot happen without it.
set -eu
: "${GH_TOKEN_FILE:?set GH_TOKEN_FILE to a fine-grained token file with push access to the demo repo}"
src=$(cd "$1" && pwd)
film=$(cd "$(dirname "$0")" && pwd)
: "${CLUSTER:=lightspeed-film}" "${NS:=konveyor-tackle}" "${REPO:=fabianvf/coolstore}"
export KIND_EXPERIMENTAL_PROVIDER=podman KUBECONFIG="${KUBECONFIG:-$HOME/.kube/config}"

cd "$src"
KIND_CLUSTER=$CLUSTER ./hack/start-kind.sh
KONVEYOR_NS=$NS ./hack/install-konveyor.sh

# Local builds, loaded rather than pushed. :dev keeps imagePullPolicy at
# IfNotPresent so the kubelet uses the loaded image.
make CONTAINER_TOOL=podman agent-java-build AGENT_BASE_IMG=localhost/agent-base:dev AGENT_JAVA_IMG=localhost/agent-java:dev
make CONTAINER_TOOL=podman docker-build IMG=localhost/agentic-controller:dev
make CONTAINER_TOOL=podman controller-agent-build CONTROLLER_AGENT_IMG=localhost/agentic-controller-agent:dev
tmp=$(mktemp -d)
for img in agent-java agentic-controller agentic-controller-agent; do
  podman save -q "localhost/$img:dev" -o "$tmp/$img.tar"
  kind load image-archive "$tmp/$img.tar" --name "$CLUSTER"
done
rm -rf "$tmp"

# The UI's agentic console and steering. The :latest operator then fails on
# an OLM Subscription lookup before it reaches the controller, which is
# deployed below instead; the UI flags are set by then.
kubectl -n "$NS" patch tackle tackle --type=merge -p '{"spec":{"agentic_enabled":"true","agentic_steer_enabled":"true"}}'
for _ in $(seq 60); do
  kubectl -n "$NS" get deploy tackle-ui -o jsonpath='{.spec.template.spec.containers[0].env}' | grep -q '"AGENTIC_STEER_ENABLED","value":"true"' && break
  sleep 5
done

make deploy IMG=localhost/agentic-controller:dev
kubectl apply -k config/defaults/ -n "$NS"
kubectl -n agentic-controller-system set env deployment/agentic-controller-controller-manager VERIFICATION_IMAGE=localhost/agentic-controller-agent:dev
kubectl -n agentic-controller-system rollout status deployment/agentic-controller-controller-manager --timeout=300s

# Proxy first and ready, or the Gateway's verification finds nothing there.
ant auth print-credentials --access-token |
  kubectl -n "$NS" create secret generic film-anthropic-token --from-file=token=/dev/stdin --dry-run=client -o yaml |
  kubectl -n "$NS" apply -f -
kubectl -n "$NS" apply -f "$film/token-proxy.yaml"
kubectl -n "$NS" rollout status deploy/film-token-proxy --timeout=300s
kubectl -n "$NS" apply -f "$film/cluster.yaml"
kubectl -n "$NS" wait gateway/film-haiku --for=condition=Ready --timeout=300s

kubectl -n "$NS" port-forward svc/tackle-hub 18080:8080 >/dev/null 2>&1 &
pf=$!
sleep 3
# The push credential, attached to Coolstore as its source identity.
identity=$(python3 -c 'import json,os,sys; print(json.dumps({"kind":"source","name":"film-coolstore-push","user":sys.argv[1].split("/")[0],"password":open(os.environ["GH_TOKEN_FILE"]).read().strip()}))' "$REPO" |
  curl -sf -X POST http://localhost:18080/identities -H 'Content-Type: application/json' -d @- | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
curl -sf -X POST http://localhost:18080/applications -H 'Content-Type: application/json' \
  -d "{\"name\":\"Coolstore\",\"repository\":{\"kind\":\"git\",\"url\":\"https://github.com/$REPO.git\",\"branch\":\"demo/lightspeed-base\"},\"identities\":[{\"id\":$identity,\"role\":\"source\"}]}" >/dev/null
kill $pf
echo "ready: kubectl -n $NS port-forward svc/tackle-ui 18081:8080, then KONVEYOR_URL=http://localhost:18081 record.sh"
