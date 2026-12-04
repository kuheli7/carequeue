# CareQueue

A token queue system for a clinic outpatient department, built as an end-to-end
DevOps mini project: **CI/CD with GitHub Actions and Argo CD, deployment on
Kubernetes, and monitoring with Prometheus and Grafana.**

Patients take a token on the kiosk page, the waiting room screen shows which
token each counter is serving, and staff call the next patient from the staff
console (protected by a PIN).

## How it fits together

```
git push ──► GitHub Actions ──► test ──► build image ──► push to Docker Hub
                                                    │
                                                    ▼
                                    bot commits new image tag to k8s/
                                                    │
                                                    ▼
             Argo CD (in the cluster) sees the change and syncs k8s/
                                                    │
                                                    ▼
   Kubernetes: carequeue Deployment (3 pods) + Redis + simulator + CronJob
                                                    │
                                                    ▼
      Prometheus scrapes /metrics ──► Grafana dashboard + alert rules
```

## Repository layout

| Path | What it holds |
| --- | --- |
| `app/` | Node.js 22 + Express app, tests, Dockerfile |
| `.github/workflows/ci-cd.yml` | Pipeline: test, build, smoke test, push, update manifests |
| `k8s/` | Kubernetes manifests that Argo CD deploys |
| `k8s/monitoring/` | ServiceMonitor, alert rules and Grafana dashboard |
| `argocd/application.yaml` | Argo CD Application pointing at `k8s/` |
| `platform/monitoring-values.yaml` | Helm values for kube-prometheus-stack |
| `docker-compose.yml` | Local run with Redis on http://localhost:3100 |

## One-time cluster setup

```bash
# Secrets are created by hand so they never appear in this public repo
kubectl create namespace carequeue
kubectl -n carequeue create secret generic carequeue-secret --from-literal=STAFF_PIN=<pin>
kubectl create namespace monitoring
kubectl -n monitoring create secret generic grafana-admin \
  --from-literal=admin-user=admin --from-literal=admin-password=<password>

# Monitoring
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm install monitoring prometheus-community/kube-prometheus-stack -n monitoring -f platform/monitoring-values.yaml

# Argo CD
kubectl create namespace argocd
kubectl apply -n argocd --server-side -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl apply -f argocd/application.yaml
```

The pipeline needs two repository secrets: `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`.

## Opening the UIs

```bash
kubectl -n carequeue port-forward svc/carequeue 8088:80                                # app: http://localhost:8088
kubectl -n monitoring port-forward svc/monitoring-grafana 3002:80                      # Grafana: http://localhost:3002
kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-prometheus 9091:9090    # Prometheus: http://localhost:9091
kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-alertmanager 9094:9093  # Alertmanager: http://localhost:9094
kubectl -n argocd port-forward svc/argocd-server 8443:443                              # Argo CD: https://localhost:8443
```

## API

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/tokens` | take a token |
| GET | `/api/tokens/:id` | token status |
| GET | `/api/board` | waiting room board |
| POST | `/api/staff/call-next` | needs `X-Staff-Pin` |
| GET | `/health`, `/metrics` | probes and Prometheus |
