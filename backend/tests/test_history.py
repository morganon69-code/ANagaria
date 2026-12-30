from app import services

API = "/api/v1"


def _design(client, headers=None):
    conf = client.post(API + "/configurations", json={"category": "wardrobe"}, headers=headers or {}).json()
    return conf, API + "/configurations/" + conf["id"], headers or {"X-Guest-Token": conf["guest_token"]}


def _width(client, path, headers, version, width):
    r = client.patch(path, headers=headers, json={"expected_version": version, "op": "set_dimensions", "args": {"width": width}})
    assert r.status_code == 200, r.text
    return r.json()


def test_history_lists_every_version_and_changes_nothing(client):
    conf, path, guest = _design(client)
    now = _width(client, path, guest, 1, 2600)
    history = client.get(path + "/versions", headers=guest).json()
    assert [v["version"] for v in history] == [1, 2]
    assert [v["source"] for v in history] == ["create", "manual"]
    assert history[0]["data"] == conf["data"] and history[1]["data"] == now["data"]
    assert set(history[0]) == {"version", "data", "source", "created_at"}  # no author ids
    assert client.get(path, headers=guest).json() == {k: v for k, v in now.items()}


def test_history_is_only_for_who_may_read_the_design(client, customer, admin_headers):
    _, path, owner = _design(client, customer)
    other = client.post(API + "/auth/register", json={"name": "אחר", "email": "history-other@example.com",
                                                      "phone": "050-0000000", "password": "secret-pass"}).json()["token"]
    assert client.get(path + "/versions", headers=owner).status_code == 200
    assert client.get(path + "/versions", headers=admin_headers).status_code == 200
    assert client.get(path + "/versions", headers={"Authorization": "Bearer " + other}).status_code == 404
    assert client.get(path + "/versions").status_code == 404
    assert client.get(API + "/configurations/missing/versions", headers=admin_headers).status_code == 404


def test_share_link_does_not_open_the_history(client):
    _, path, guest = _design(client)
    _, other_path, _ = _design(client)
    token = client.post(path + "/share", headers=guest).json()["token"]
    for headers in ({"X-Guest-Token": token}, {"Authorization": "Bearer " + token}):
        assert client.get(path + "/versions", headers=headers).status_code == 404
    assert client.get(other_path + "/versions", headers=guest).status_code == 404


def test_long_history_keeps_the_first_version_and_the_latest(client, monkeypatch):
    monkeypatch.setattr(services, "HISTORY_LIMIT", 3)
    _, path, guest = _design(client)
    for v in range(1, 6):
        _width(client, path, guest, v, 2000 + v * 100)
    assert [v["version"] for v in client.get(path + "/versions", headers=guest).json()] == [1, 4, 5, 6]
