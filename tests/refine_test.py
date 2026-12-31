import math, sys
import numpy as np
sys.path.insert(0, "tools")
from read import project
from refine import solve, turned

def camera(x, y):
    # Level camera facing north: x right = east, y down = -up, z forward = north.
    return {"xy": (x, y), "R": np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float), "camera_type": "perspective", "camera_parameters": [0.8, 0, 0]}

corners = [(-8, 30, False), (8, 30, False), (-8, 30, True), (8, 30, True), (8, 45, False), (8, 45, True)]
views = []
for believed, error in ((camera(-3, 0), (2.0, -1.5, 0.05)), (camera(12, 2), (-1.0, 1.0, -0.04))):
    truth = turned(believed, error[2], 0, error[0], error[1])
    world = np.array([[x, y, 21 if roof else 0] for x, y, roof in corners], float)
    px, _ = project(truth, world, 2048, 1536)
    views.append((believed, (2048, 1536), [(x, y, roof, *(q / [2048, 1536] * 1000)) for (x, y, roof), q in zip(corners, px)]))
moves, height, miss = solve(views, 15.0)
assert abs(height - 21) < 2, height
assert miss < 8, miss
print("ok", round(height, 1), round(miss, 1), np.round(moves, 2).tolist())
